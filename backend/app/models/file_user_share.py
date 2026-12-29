from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, Index, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


class FileUserShare(Base):
    __tablename__ = "file_user_shares"

    __table_args__ = (
        UniqueConstraint("file_id", "recipient_id", name="uq_file_user_shares_file_recipient"),
        Index("ix_file_user_shares_recipient_revoked", "recipient_id", "revoked_at"),
        Index("ix_file_user_shares_file_created", "file_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    file_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("files.id", ondelete="CASCADE"), nullable=False
    )
    owner_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    recipient_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    file: Mapped["StoredFile"] = relationship()
    owner: Mapped["User"] = relationship(foreign_keys=[owner_id])
    recipient: Mapped["User"] = relationship(foreign_keys=[recipient_id])
