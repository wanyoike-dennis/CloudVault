from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models import ActivityLog, Folder, User
from app.schemas.folder import FolderCreateRequest, FolderResponse


router = APIRouter(prefix="/folders", tags=["Folders"])


@router.get("", response_model=list[FolderResponse])
def list_folders(
    parent_id: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Folder).where(Folder.owner_id == current_user.id)
    if parent_id is None:
        query = query.where(Folder.parent_id.is_(None))
    else:
        from uuid import UUID
        try:
            parsed_parent_id = UUID(parent_id)
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid parent folder ID")
        parent = db.scalar(
            select(Folder).where(
                Folder.id == parsed_parent_id,
                Folder.owner_id == current_user.id,
            )
        )
        if parent is None:
            raise HTTPException(status_code=404, detail="Folder not found")
        query = query.where(Folder.parent_id == parsed_parent_id)

    return db.scalars(query.order_by(Folder.name.asc())).all()


@router.post("", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
def create_folder(
    data: FolderCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Folder name cannot be empty")

    if data.parent_id is not None:
        parent = db.scalar(
            select(Folder).where(
                Folder.id == data.parent_id,
                Folder.owner_id == current_user.id,
            )
        )
        if parent is None:
            raise HTTPException(status_code=404, detail="Parent folder not found")

    existing = db.scalar(
        select(Folder).where(
            Folder.owner_id == current_user.id,
            Folder.parent_id == data.parent_id,
            Folder.name == name,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="A folder with this name already exists here")

    folder = Folder(owner_id=current_user.id, parent_id=data.parent_id, name=name)
    db.add(folder)
    db.flush()
    db.add(ActivityLog(
        user_id=current_user.id,
        action="folder.created",
        resource_type="folder",
        resource_id=str(folder.id),
        details={"name": name},
    ))
    db.commit()
    db.refresh(folder)
    return folder
