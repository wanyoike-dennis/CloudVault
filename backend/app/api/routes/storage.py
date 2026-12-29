from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models import StoredFile, User


router = APIRouter(prefix="/storage", tags=["Storage"])


@router.get("/usage")
def get_storage_usage(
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
    return {"used_bytes": used_bytes, "file_count": file_count}
