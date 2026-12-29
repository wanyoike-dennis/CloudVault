"""add file version history

Revision ID: 6f1c9a2d8b40
Revises: dda372f2a6d7
Create Date: 2026-12-29 12:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "6f1c9a2d8b40"
down_revision: Union[str, Sequence[str], None] = "dda372f2a6d7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "files",
        sa.Column("current_version", sa.Integer(), server_default="1", nullable=False),
    )

    op.create_table(
        "file_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=150), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("checksum", sa.String(length=64), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["file_id"], ["files.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_key"),
        sa.UniqueConstraint(
            "file_id", "version_number", name="uq_file_versions_file_number"
        ),
    )
    op.create_index(
        "ix_file_versions_file_created",
        "file_versions",
        ["file_id", "created_at"],
        unique=False,
    )

    # Existing uploads become version 1 without copying their stored bytes.
    op.execute(
        sa.text(
            """
            INSERT INTO file_versions (
                id, file_id, version_number, storage_key, mime_type,
                size_bytes, checksum, created_by, created_at
            )
            SELECT
                gen_random_uuid(), id, 1, storage_key, mime_type,
                size_bytes, checksum, owner_id, created_at
            FROM files
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_file_versions_file_created", table_name="file_versions")
    op.drop_table("file_versions")
    op.drop_column("files", "current_version")
