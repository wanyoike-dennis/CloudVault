from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models import ActivityLog, StarredFile, StoredFile, User
from app.schemas.file import FileResponse


router = APIRouter(prefix="/starred", tags=["Starred files"])


@router.get("", response_model=list[FileResponse])
def list_starred_files(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.scalars(
        select(StoredFile)
        .join(StarredFile, StarredFile.file_id == StoredFile.id)
        .where(
            StarredFile.user_id == current_user.id,
            StoredFile.owner_id == current_user.id,
            StoredFile.deleted_at.is_(None),
        )
        .order_by(StarredFile.created_at.desc())
    ).all()


@router.post("/{file_id}", response_model=FileResponse, status_code=status.HTTP_201_CREATED)
def star_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file = db.scalar(
        select(StoredFile).where(
            StoredFile.id == file_id,
            StoredFile.owner_id == current_user.id,
            StoredFile.deleted_at.is_(None),
        )
    )
    if stored_file is None:
        raise HTTPException(status_code=404, detail="File not found")

    existing = db.scalar(
        select(StarredFile).where(
            StarredFile.user_id == current_user.id,
            StarredFile.file_id == file_id,
        )
    )
    if existing is None:
        db.add(StarredFile(user_id=current_user.id, file_id=file_id))
        db.add(ActivityLog(
            user_id=current_user.id,
            action="file.starred",
            resource_type="file",
            resource_id=str(file_id),
            details={"name": stored_file.original_name},
        ))
        db.commit()
    return stored_file


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def unstar_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    starred = db.scalar(
        select(StarredFile)
        .join(StoredFile, StoredFile.id == StarredFile.file_id)
        .where(
            StarredFile.user_id == current_user.id,
            StarredFile.file_id == file_id,
            StoredFile.owner_id == current_user.id,
        )
    )
    if starred is None:
        raise HTTPException(status_code=404, detail="Starred file not found")

    db.delete(starred)
    db.add(ActivityLog(
        user_id=current_user.id,
        action="file.unstarred",
        resource_type="file",
        resource_id=str(file_id),
    ))
    db.commit()
    return None
