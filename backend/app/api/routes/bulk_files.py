import os
from datetime import datetime, timezone
from tempfile import NamedTemporaryFile
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask

from app.api.dependencies import get_current_user, get_db
from app.models import ActivityLog, FileVersion, Folder, StoredFile, User
from app.services.file_storage import get_storage_path, remove_stored_file


router = APIRouter(prefix="/files/bulk", tags=["Files"])


class BulkFileRequest(BaseModel):
    file_ids: list[UUID] = Field(min_length=1, max_length=100)


class BulkMoveRequest(BulkFileRequest):
    destination_folder_id: UUID | None = None


def _get_files(
    db: Session,
    file_ids: list[UUID],
    owner_id: UUID,
    *,
    deleted: bool,
) -> list[StoredFile]:
    unique_ids = set(file_ids)
    deleted_filter = (
        StoredFile.deleted_at.is_not(None)
        if deleted
        else StoredFile.deleted_at.is_(None)
    )
    files = db.scalars(
        select(StoredFile).where(
            StoredFile.id.in_(unique_ids),
            StoredFile.owner_id == owner_id,
            deleted_filter,
        )
    ).all()
    if len(files) != len(unique_ids):
        raise HTTPException(status_code=404, detail="One or more files were not found")
    return files


@router.post("/move")
def bulk_move_files(
    data: BulkMoveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    files = _get_files(db, data.file_ids, current_user.id, deleted=False)
    if data.destination_folder_id is not None:
        destination = db.scalar(
            select(Folder).where(
                Folder.id == data.destination_folder_id,
                Folder.owner_id == current_user.id,
            )
        )
        if destination is None:
            raise HTTPException(status_code=404, detail="Destination folder not found")

    for stored_file in files:
        previous_folder_id = stored_file.folder_id
        stored_file.folder_id = data.destination_folder_id
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.moved",
            resource_type="file",
            resource_id=str(stored_file.id),
            details={
                "name": stored_file.original_name,
                "from_folder_id": str(previous_folder_id) if previous_folder_id else None,
                "to_folder_id": str(data.destination_folder_id) if data.destination_folder_id else None,
            },
        ))

    db.commit()
    return {"updated_count": len(files)}


@router.post("/delete")
def bulk_delete_files(
    data: BulkFileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    files = _get_files(db, data.file_ids, current_user.id, deleted=False)
    deleted_at = datetime.now(timezone.utc)
    for stored_file in files:
        stored_file.deleted_at = deleted_at
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.deleted",
            resource_type="file",
            resource_id=str(stored_file.id),
            details={"name": stored_file.original_name, "bulk": True},
        ))
    db.commit()
    return {"updated_count": len(files)}


@router.post("/restore")
def bulk_restore_files(
    data: BulkFileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    files = _get_files(db, data.file_ids, current_user.id, deleted=True)
    for stored_file in files:
        stored_file.deleted_at = None
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.restored",
            resource_type="file",
            resource_id=str(stored_file.id),
            details={"name": stored_file.original_name, "bulk": True},
        ))
    db.commit()
    return {"updated_count": len(files)}


@router.post("/permanent")
def bulk_permanently_delete_files(
    data: BulkFileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    files = _get_files(db, data.file_ids, current_user.id, deleted=True)
    storage_keys: set[str] = set()
    versions_by_file: dict[UUID, list[FileVersion]] = {}

    for stored_file in files:
        versions = db.scalars(
            select(FileVersion).where(FileVersion.file_id == stored_file.id)
        ).all()
        versions_by_file[stored_file.id] = versions
        storage_keys.add(stored_file.storage_key)
        storage_keys.update(version.storage_key for version in versions)

    # Remove private objects before deleting metadata so a storage failure leaves
    # every selected item recoverable in the recycle bin.
    for storage_key in storage_keys:
        remove_stored_file(storage_key)

    for stored_file in files:
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.permanently_deleted",
            resource_type="file",
            resource_id=str(stored_file.id),
            details={
                "name": stored_file.original_name,
                "versions_deleted": len(versions_by_file[stored_file.id]),
                "bulk": True,
            },
        ))
        db.delete(stored_file)

    db.commit()
    return {"deleted_count": len(files)}


@router.post("/download")
def download_files_archive(
    data: BulkFileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    files = _get_files(db, data.file_ids, current_user.id, deleted=False)
    temporary = NamedTemporaryFile(prefix="cloudvault-", suffix=".zip", delete=False)
    archive_path = temporary.name
    temporary.close()

    used_names: set[str] = set()
    try:
        with ZipFile(archive_path, "w", compression=ZIP_DEFLATED) as archive:
            for stored_file in files:
                try:
                    path = get_storage_path(stored_file.storage_key)
                except (ValueError, FileNotFoundError):
                    raise HTTPException(status_code=404, detail="A selected file is unavailable")

                archive_name = stored_file.original_name
                stem, extension = os.path.splitext(archive_name)
                suffix = 2
                while archive_name.casefold() in used_names:
                    archive_name = f"{stem} ({suffix}){extension}"
                    suffix += 1
                used_names.add(archive_name.casefold())
                archive.write(path, arcname=archive_name)
    except Exception:
        if os.path.exists(archive_path):
            os.unlink(archive_path)
        raise

    return FileResponse(
        archive_path,
        media_type="application/zip",
        filename="cloudvault-files.zip",
        background=BackgroundTask(os.unlink, archive_path),
    )
