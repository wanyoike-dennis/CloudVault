from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DirectShareCreateRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class DirectShareResponse(BaseModel):
    id: UUID
    file_id: UUID
    recipient_email: str
    recipient_name: str
    created_at: datetime
    revoked_at: datetime | None

    model_config = ConfigDict(from_attributes=True)


class SharedWithMeResponse(BaseModel):
    share_id: UUID
    file_id: UUID
    original_name: str
    mime_type: str | None
    size_bytes: int
    current_version: int
    shared_at: datetime
    owner_email: str
    owner_name: str
