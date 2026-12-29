from pathlib import PurePath, PureWindowsPath
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse as DownloadResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models import ActivityLog, Folder, StoredFile, User
from app.schemas.file import FileResponse, StorageUsageResponse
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

    original_name = _clean_filename(file.filename)
    storage_key = None
    try:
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


@router.get("/storage-usage", response_model=StorageUsageResponse)
def storage_usage(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    used_bytes = db.scalar(
        select(func.coalesce(func.sum(StoredFile.size_bytes), 0)).where(
            StoredFile.owner_id == current_user.id,
            StoredFile.deleted_at.is_(None),
        )
    ) or 0
    file_count = db.scalar(
        select(func.count(StoredFile.id)).where(
            StoredFile.owner_id == current_user.id,
            StoredFile.deleted_at.is_(None),
        )
    ) or 0
    maximum = settings.max_upload_size
    return StorageUsageResponse(
        used_bytes=used_bytes,
        max_bytes=maximum,
        file_count=file_count,
        usage_percent=round(min(used_bytes / maximum * 100, 100), 2) if maximum else 0,
    )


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
