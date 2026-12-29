from pathlib import PurePath, PureWindowsPath
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse as DownloadResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models import ActivityLog, FileVersion, Folder, StoredFile, User
from app.schemas.file import FileResponse, FileVersionResponse
from app.services.file_storage import (
    UploadTooLargeError,
    copy_stored_file,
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


def _owned_version(
    db: Session, file_id: UUID, version_id: UUID
) -> FileVersion:
    version = db.scalar(
        select(FileVersion).where(
            FileVersion.id == version_id,
            FileVersion.file_id == file_id,
        )
    )
    if version is None:
        raise HTTPException(status_code=404, detail="File version not found")
    return version


def _next_version_number(db: Session, file_id: UUID) -> int:
    latest = db.scalar(
        select(func.max(FileVersion.version_number)).where(
            FileVersion.file_id == file_id
        )
    )
    return (latest or 0) + 1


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


@router.get("/search")
def search_workspace(
    q: str = Query(min_length=1, max_length=255),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Search the authenticated user's active files and folders by name."""
    term = f"%{q.strip()}%"
    files = db.scalars(
        select(StoredFile)
        .where(
            StoredFile.owner_id == current_user.id,
            StoredFile.deleted_at.is_(None),
            StoredFile.original_name.ilike(term),
        )
        .order_by(StoredFile.updated_at.desc())
        .limit(100)
    ).all()
    folders = db.scalars(
        select(Folder)
        .where(
            Folder.owner_id == current_user.id,
            Folder.name.ilike(term),
        )
        .order_by(Folder.updated_at.desc())
        .limit(100)
    ).all()
    return {"files": files, "folders": folders}


@router.get("/recent", response_model=list[FileResponse])
def list_recent_files(
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the user's most recently uploaded or modified active files."""
    return db.scalars(
        select(StoredFile)
        .where(
            StoredFile.owner_id == current_user.id,
            StoredFile.deleted_at.is_(None),
        )
        .order_by(StoredFile.updated_at.desc(), StoredFile.created_at.desc())
        .limit(limit)
    ).all()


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
        current_version=1,
    )
    db.add(stored_file)
    try:
        db.flush()
        db.add(
            FileVersion(
                file_id=stored_file.id,
                version_number=1,
                storage_key=storage_key,
                mime_type=file.content_type,
                size_bytes=size_bytes,
                checksum=checksum,
                created_by=current_user.id,
            )
        )
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.uploaded",
            resource_type="file",
            resource_id=str(stored_file.id),
            details={"name": original_name, "size_bytes": size_bytes, "version": 1},
        ))
        db.commit()
        db.refresh(stored_file)
    except Exception:
        db.rollback()
        remove_stored_file(storage_key)
        raise
    return stored_file


@router.get("/{file_id}/versions", response_model=list[FileVersionResponse])
def list_file_versions(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _owned_file(db, file_id, current_user.id)
    return db.scalars(
        select(FileVersion)
        .where(FileVersion.file_id == file_id)
        .order_by(FileVersion.version_number.desc())
    ).all()


@router.post(
    "/{file_id}/versions",
    response_model=FileVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_file_version(
    file_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_file(db, file_id, current_user.id)
    version_number = _next_version_number(db, stored_file.id)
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

    version = FileVersion(
        file_id=stored_file.id,
        version_number=version_number,
        storage_key=storage_key,
        mime_type=file.content_type,
        size_bytes=size_bytes,
        checksum=checksum,
        created_by=current_user.id,
    )
    stored_file.storage_key = storage_key
    stored_file.mime_type = file.content_type
    stored_file.size_bytes = size_bytes
    stored_file.checksum = checksum
    stored_file.current_version = version_number
    db.add(version)
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.version_uploaded",
        resource_type="file",
        resource_id=str(stored_file.id),
        details={"version": version_number, "size_bytes": size_bytes},
    ))
    try:
        db.commit()
        db.refresh(version)
    except Exception:
        db.rollback()
        remove_stored_file(storage_key)
        raise
    return version


@router.get("/{file_id}/versions/{version_id}/download")
def download_file_version(
    file_id: UUID,
    version_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_file(db, file_id, current_user.id)
    version = _owned_version(db, stored_file.id, version_id)
    try:
        path = get_storage_path(version.storage_key)
    except (ValueError, FileNotFoundError):
        raise HTTPException(status_code=404, detail="Stored file version is unavailable")

    return DownloadResponse(
        path=path,
        filename=stored_file.original_name,
        media_type=version.mime_type or "application/octet-stream",
    )


@router.post(
    "/{file_id}/versions/{version_id}/restore",
    response_model=FileVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def restore_file_version(
    file_id: UUID,
    version_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_file(db, file_id, current_user.id)
    source_version = _owned_version(db, stored_file.id, version_id)
    version_number = _next_version_number(db, stored_file.id)
    try:
        storage_key, size_bytes, checksum = copy_stored_file(
            current_user.id, source_version.storage_key
        )
    except (ValueError, FileNotFoundError):
        raise HTTPException(status_code=404, detail="Stored file version is unavailable")

    restored_version = FileVersion(
        file_id=stored_file.id,
        version_number=version_number,
        storage_key=storage_key,
        mime_type=source_version.mime_type,
        size_bytes=size_bytes,
        checksum=checksum,
        created_by=current_user.id,
    )
    stored_file.storage_key = storage_key
    stored_file.mime_type = source_version.mime_type
    stored_file.size_bytes = size_bytes
    stored_file.checksum = checksum
    stored_file.current_version = version_number
    db.add(restored_version)
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.version_restored",
        resource_type="file",
        resource_id=str(stored_file.id),
        details={
            "restored_from_version": source_version.version_number,
            "new_version": version_number,
        },
    ))
    try:
        db.commit()
        db.refresh(restored_version)
    except Exception:
        db.rollback()
        remove_stored_file(storage_key)
        raise
    return restored_version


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
    file_id_value = str(stored_file.id)
    file_name = stored_file.original_name

    versions = db.scalars(
        select(FileVersion).where(FileVersion.file_id == stored_file.id)
    ).all()
    storage_keys = {stored_file.storage_key}
    storage_keys.update(version.storage_key for version in versions)

    # Remove every private object before deleting metadata. Missing objects are
    # safe to retry; a storage error leaves the database records in the bin.
    for storage_key in storage_keys:
        remove_stored_file(storage_key)

    db.delete(stored_file)
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.permanently_deleted",
        resource_type="file",
        resource_id=file_id_value,
        details={"name": file_name, "versions_deleted": len(versions)},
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
