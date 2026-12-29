"""add direct file shares

Revision ID: b73a2c91d4e6
Revises: 6f1c9a2d8b40
Create Date: 2026-12-29
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "b73a2c91d4e6"
down_revision = "6f1c9a2d8b40"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "file_user_shares",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("file_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("recipient_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["file_id"], ["files.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recipient_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("file_id", "recipient_id", name="uq_file_user_shares_file_recipient"),
    )
    op.create_index(
        "ix_file_user_shares_recipient_revoked",
        "file_user_shares",
        ["recipient_id", "revoked_at"],
    )
    op.create_index(
        "ix_file_user_shares_file_created",
        "file_user_shares",
        ["file_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_file_user_shares_file_created", table_name="file_user_shares")
    op.drop_index("ix_file_user_shares_recipient_revoked", table_name="file_user_shares")
    op.drop_table("file_user_shares")
