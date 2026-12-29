from pathlib import PurePath, PureWindowsPath
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse as DownloadResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models import ActivityLog, Folder, StoredFile, User
from app.schemas.file import FileResponse
from app.services.file_storage import (
    UploadTooLargeError,
    get_storage_path,
    remove_stored_file,
    save_upload,
)


router = APIRouter(prefix="/files", tags=["Files"])


def _clean_filename(filename: str | None) -> str:
    raw_name = (filename or "untitled").replace("\\", "/")
    name = PurePath(raw_name).name
    name = PureWindowsPath(name).name
    name = name.strip().strip(".")
    if not name or name in {".", ".."}:
        raise HTTPException(status_code=422, detail="A valid file name is required")
    return name[:255]


def _owned_file(db: Session, file_id: UUID, owner_id: UUID) -> StoredFile:
    stored_file = db.scalar(
        select(StoredFile).where(
            StoredFile.id == file_id,
            StoredFile.owner_id == owner_id,
            StoredFile.deleted_at.is_(None),
        )
    )
    if stored_file is None:
        raise HTTPException(status_code=404, detail="File not found")
    return stored_file


def _owned_deleted_file(db: Session, file_id: UUID, owner_id: UUID) -> StoredFile:
    stored_file = db.scalar(
        select(StoredFile).where(
            StoredFile.id == file_id,
            StoredFile.owner_id == owner_id,
            StoredFile.deleted_at.is_not(None),
        )
    )
    if stored_file is None:
        raise HTTPException(status_code=404, detail="Deleted file not found")
    return stored_file


@router.get("", response_model=list[FileResponse])
def list_files(
    folder_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if folder_id is not None:
        folder = db.scalar(
            select(Folder).where(
                Folder.id == folder_id,
                Folder.owner_id == current_user.id,
            )
        )
        if folder is None:
            raise HTTPException(status_code=404, detail="Folder not found")

    query = select(StoredFile).where(
        StoredFile.owner_id == current_user.id,
        StoredFile.deleted_at.is_(None),
        StoredFile.folder_id == folder_id,
    )
    return db.scalars(query.order_by(StoredFile.created_at.desc())).all()


@router.get("/recycle-bin", response_model=list[FileResponse])
def list_recycle_bin(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(StoredFile).where(
        StoredFile.owner_id == current_user.id,
        StoredFile.deleted_at.is_not(None),
    )
    return db.scalars(query.order_by(StoredFile.deleted_at.desc())).all()


@router.post("/upload", response_model=FileResponse, status_code=status.HTTP_201_CREATED)
def upload_file(
    file: UploadFile = File(...),
    folder_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if folder_id is not None:
        folder = db.scalar(
            select(Folder).where(
                Folder.id == folder_id,
                Folder.owner_id == current_user.id,
            )
        )
        if folder is None:
            raise HTTPException(status_code=404, detail="Folder not found")

    storage_key = None
    try:
        original_name = _clean_filename(file.filename)
        storage_key, size_bytes, checksum = save_upload(current_user.id, file.file)
    except UploadTooLargeError:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.max_upload_size}-byte upload limit",
        )
    finally:
        file.file.close()

    stored_file = StoredFile(
        owner_id=current_user.id,
        folder_id=folder_id,
        original_name=original_name,
        storage_key=storage_key,
        mime_type=file.content_type,
        size_bytes=size_bytes,
        checksum=checksum,
    )
    db.add(stored_file)
    try:
        db.flush()
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.uploaded",
            resource_type="file",
            resource_id=str(stored_file.id),
            details={"name": original_name, "size_bytes": size_bytes},
        ))
        db.commit()
        db.refresh(stored_file)
    except Exception:
        db.rollback()
        remove_stored_file(storage_key)
        raise
    return stored_file


@router.get("/{file_id}/download")
def download_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_file(db, file_id, current_user.id)
    try:
        path = get_storage_path(stored_file.storage_key)
    except (ValueError, FileNotFoundError):
        raise HTTPException(status_code=404, detail="Stored file is unavailable")

    return DownloadResponse(
        path=path,
        filename=stored_file.original_name,
        media_type=stored_file.mime_type or "application/octet-stream",
    )


@router.post("/{file_id}/restore", response_model=FileResponse)
def restore_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_deleted_file(db, file_id, current_user.id)
    stored_file.deleted_at = None
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.restored",
        resource_type="file",
        resource_id=str(stored_file.id),
        details={"name": stored_file.original_name},
    ))
    db.commit()
    db.refresh(stored_file)
    return stored_file


@router.delete("/{file_id}/permanent", status_code=status.HTTP_204_NO_CONTENT)
def permanently_delete_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_deleted_file(db, file_id, current_user.id)
    storage_key = stored_file.storage_key
    file_id_value = str(stored_file.id)
    file_name = stored_file.original_name

    # Delete the private object first. If storage deletion fails, the database
    # record remains in the recycle bin so the operation can be retried.
    # Object removal is idempotent, so a database commit failure can also be
    # retried without requiring the object to exist again.
    remove_stored_file(storage_key)

    db.delete(stored_file)
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.permanently_deleted",
        resource_type="file",
        resource_id=file_id_value,
        details={"name": file_name},
    ))
    db.commit()
    return None


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_file(db, file_id, current_user.id)
    stored_file.deleted_at = func.now()
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.deleted",
        resource_type="file",
        resource_id=str(stored_file.id),
        details={"name": stored_file.original_name},
    ))
    db.commit()
    return None
