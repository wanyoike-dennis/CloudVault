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
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StorageUsageResponse(BaseModel):
    used_bytes: int
    max_bytes: int
    file_count: int
    usage_percent: float
