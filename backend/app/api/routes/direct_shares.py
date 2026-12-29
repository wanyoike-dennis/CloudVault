from datetime import datetime, timezone
import re
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse as DownloadResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models import ActivityLog, FileUserShare, StoredFile, User
from app.schemas.direct_share import (
    DirectShareCreateRequest,
    DirectShareResponse,
    SharedWithMeResponse,
)
from app.services.file_storage import get_storage_path


router = APIRouter(tags=["Direct file sharing"])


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


def _direct_share_response(share: FileUserShare, recipient: User) -> dict:
    return {
        "id": share.id,
        "file_id": share.file_id,
        "recipient_email": recipient.email,
        "recipient_name": recipient.full_name,
        "created_at": share.created_at,
        "revoked_at": share.revoked_at,
    }


@router.post(
    "/files/{file_id}/recipients",
    response_model=DirectShareResponse,
    status_code=status.HTTP_201_CREATED,
)
def share_file_with_user(
    file_id: UUID,
    data: DirectShareCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = _owned_active_file(db, file_id, current_user.id)
    email = data.email.strip().lower()
    if re.fullmatch(r"[^@\\s]+@[^@\\s]+\\.[^@\\s]+", email) is None:
        raise HTTPException(status_code=422, detail="Enter a valid email address")

    recipient = db.scalar(
        select(User).where(func.lower(User.email) == email, User.is_active.is_(True))
    )
    if recipient is None:
        raise HTTPException(status_code=404, detail="No active CloudVault account uses that email")
    if recipient.id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot share a file with yourself")

    share = db.scalar(
        select(FileUserShare).where(
            FileUserShare.file_id == stored_file.id,
            FileUserShare.recipient_id == recipient.id,
        )
    )
    now = datetime.now(timezone.utc)
    if share is None:
        share = FileUserShare(
            file_id=stored_file.id,
            owner_id=current_user.id,
            recipient_id=recipient.id,
        )
        db.add(share)
    else:
        share.owner_id = current_user.id
        share.revoked_at = None
        share.created_at = now

    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.shared_with_user",
        resource_type="file",
        resource_id=str(stored_file.id),
        details={"recipient_id": str(recipient.id), "recipient_email": recipient.email},
    ))
    db.commit()
    db.refresh(share)
    return _direct_share_response(share, recipient)


@router.get(
    "/files/{file_id}/recipients",
    response_model=list[DirectShareResponse],
)
def list_file_recipients(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _owned_active_file(db, file_id, current_user.id)
    rows = db.execute(
        select(FileUserShare, User)
        .join(User, User.id == FileUserShare.recipient_id)
        .where(
            FileUserShare.file_id == file_id,
            FileUserShare.owner_id == current_user.id,
        )
        .order_by(FileUserShare.created_at.desc())
    ).all()
    return [_direct_share_response(share, recipient) for share, recipient in rows]


@router.delete(
    "/files/{file_id}/recipients/{share_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def revoke_direct_file_share(
    file_id: UUID,
    share_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _owned_active_file(db, file_id, current_user.id)
    share = db.scalar(
        select(FileUserShare).where(
            FileUserShare.id == share_id,
            FileUserShare.file_id == file_id,
            FileUserShare.owner_id == current_user.id,
        )
    )
    if share is None:
        raise HTTPException(status_code=404, detail="File share not found")
    if share.revoked_at is None:
        share.revoked_at = datetime.now(timezone.utc)
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.direct_share_revoked",
            resource_type="file",
            resource_id=str(file_id),
            details={"share_id": str(share.id), "recipient_id": str(share.recipient_id)},
        ))
        db.commit()
    return None


@router.get(
    "/shared-with-me",
    response_model=list[SharedWithMeResponse],
)
def list_shared_with_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = db.execute(
        select(FileUserShare, StoredFile, User)
        .join(StoredFile, StoredFile.id == FileUserShare.file_id)
        .join(User, User.id == FileUserShare.owner_id)
        .where(
            FileUserShare.recipient_id == current_user.id,
            FileUserShare.revoked_at.is_(None),
            StoredFile.deleted_at.is_(None),
        )
        .order_by(FileUserShare.created_at.desc())
    ).all()
    return [
        {
            "share_id": share.id,
            "file_id": stored_file.id,
            "original_name": stored_file.original_name,
            "mime_type": stored_file.mime_type,
            "size_bytes": stored_file.size_bytes,
            "current_version": stored_file.current_version,
            "shared_at": share.created_at,
            "owner_email": owner.email,
            "owner_name": owner.full_name,
        }
        for share, stored_file, owner in rows
    ]


@router.get("/shared-with-me/{share_id}/download")
def download_shared_with_me(
    share_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = db.execute(
        select(StoredFile)
        .join(FileUserShare, FileUserShare.file_id == StoredFile.id)
        .where(
            FileUserShare.id == share_id,
            FileUserShare.recipient_id == current_user.id,
            FileUserShare.revoked_at.is_(None),
            StoredFile.deleted_at.is_(None),
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Shared file is unavailable")
    stored_file = row[0]
    try:
        path = get_storage_path(stored_file.storage_key)
    except (ValueError, FileNotFoundError):
        raise HTTPException(status_code=404, detail="Shared file is unavailable")
    return DownloadResponse(
        path=path,
        filename=stored_file.original_name,
        media_type=stored_file.mime_type or "application/octet-stream",
    )
