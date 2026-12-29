from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class FileResponse(BaseModel):
    id: UUID
    folder_id: UUID | None
    original_name: str
    mime_type: str | None
    size_bytes: int
    checksum: str | None
    current_version: int = 1
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FileVersionResponse(BaseModel):
    id: UUID
    file_id: UUID
    version_number: int
    mime_type: str | None
    size_bytes: int
    checksum: str | None
    created_by: UUID
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
