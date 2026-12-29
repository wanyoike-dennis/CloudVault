from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ShareCreateRequest(BaseModel):
    expires_at: datetime | None = None


class ShareResponse(BaseModel):
    id: UUID
    file_id: UUID
    permission: str
    expires_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ShareCreatedResponse(ShareResponse):
    share_url: str


class PublicSharedFileResponse(BaseModel):
    original_name: str
    mime_type: str | None
    size_bytes: int
    created_at: datetime
    download_url: str = Field(description="Endpoint for downloading the shared file")
