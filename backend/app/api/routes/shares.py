import hashlib
import secrets
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse as DownloadResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models import ActivityLog, FileShare, StoredFile, User
from app.schemas.share import (
    PublicSharedFileResponse,
    ShareCreateRequest,
    ShareCreatedResponse,
    ShareResponse,
)
from app.services.file_storage import get_storage_path


router = APIRouter(prefix="/shares", tags=["File Sharing"])
files_router = APIRouter(prefix="/files", tags=["File Sharing"])


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _owned_active_file(db: Session, file_id: UUID, owner_id: UUID) -> StoredFile:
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


def _active_share(db: Session, token: str) -> tuple[FileShare, StoredFile]:
    if len(token) < 20 or len(token) > 256:
        raise HTTPException(status_code=404, detail="Share link not found")

    share = db.scalar(
        select(FileShare).where(FileShare.token_hash == _hash_token(token))
    )
    now = datetime.now(timezone.utc)
    if (
        share is None
        or share.permission != "view"
        or share.revoked_at is not None
        or (share.expires_at is not None and share.expires_at <= now)
    ):
        raise HTTPException(status_code=404, detail="Share link is invalid or expired")

    stored_file = db.scalar(
        select(StoredFile).where(
            StoredFile.id == share.file_id,
            StoredFile.deleted_at.is_(None),
        )
    )
    if stored_file is None:
        raise HTTPException(status_code=404, detail="Shared file is unavailable")
    return share, stored_file


@files_router.post(
    "/{file_id}/shares",
    response_model=ShareCreatedResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_file_share(
    file_id: UUID,
    data: ShareCreateRequest = ShareCreateRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_active_file(db, file_id, current_user.id)
    if data.expires_at is not None:
        if data.expires_at.utcoffset() is None:
            raise HTTPException(
                status_code=422,
                detail="Expiration must include a timezone",
            )
        if data.expires_at <= datetime.now(timezone.utc):
            raise HTTPException(
                status_code=422,
                detail="Expiration must be in the future",
            )

    token = secrets.token_urlsafe(32)
    share = FileShare(
        file_id=stored_file.id,
        created_by=current_user.id,
        token_hash=_hash_token(token),
        permission="view",
        expires_at=data.expires_at,
    )
    db.add(share)
    db.flush()
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.share_created",
        resource_type="file",
        resource_id=str(stored_file.id),
        details={"share_id": str(share.id), "expires_at": data.expires_at.isoformat() if data.expires_at else None},
    ))
    db.commit()
    db.refresh(share)
    return ShareCreatedResponse(
        id=share.id,
        file_id=share.file_id,
        permission=share.permission,
        expires_at=share.expires_at,
        revoked_at=share.revoked_at,
        created_at=share.created_at,
        share_url=f"{settings.frontend_base_url.rstrip('/')}/share/{token}",
    )


@files_router.get("/{file_id}/shares", response_model=list[ShareResponse])
def list_file_shares(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _owned_active_file(db, file_id, current_user.id)
    return db.scalars(
        select(FileShare)
        .where(FileShare.file_id == file_id, FileShare.created_by == current_user.id)
        .order_by(FileShare.created_at.desc())
    ).all()


@files_router.delete("/{file_id}/shares/{share_id}", response_model=ShareResponse)
def revoke_file_share(
    file_id: UUID,
    share_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _owned_active_file(db, file_id, current_user.id)
    share = db.scalar(
        select(FileShare).where(
            FileShare.id == share_id,
            FileShare.file_id == file_id,
            FileShare.created_by == current_user.id,
        )
    )
    if share is None:
        raise HTTPException(status_code=404, detail="Share link not found")
    if share.revoked_at is None:
        share.revoked_at = datetime.now(timezone.utc)
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.share_revoked",
            resource_type="file",
            resource_id=str(file_id),
            details={"share_id": str(share.id)},
        ))
        db.commit()
        db.refresh(share)
    return share


@router.get("/{token}", response_model=PublicSharedFileResponse)
def get_shared_file(
    token: str,
    db: Session = Depends(get_db),
):
    _, stored_file = _active_share(db, token)
    return PublicSharedFileResponse(
        original_name=stored_file.original_name,
        mime_type=stored_file.mime_type,
        size_bytes=stored_file.size_bytes,
        created_at=stored_file.created_at,
        download_url=f"/api/v1/shares/{token}/download",
    )


@router.get("/{token}/download")
def download_shared_file(
    token: str,
    db: Session = Depends(get_db),
):
    _, stored_file = _active_share(db, token)
    try:
        path = get_storage_path(stored_file.storage_key)
    except (ValueError, FileNotFoundError):
        raise HTTPException(status_code=404, detail="Shared file is unavailable")

    return DownloadResponse(
        path=path,
        filename=stored_file.original_name,
        media_type=stored_file.mime_type or "application/octet-stream",
    )
