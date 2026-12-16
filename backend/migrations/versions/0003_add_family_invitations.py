"""add_family_invitations

Revision ID: 0003_add_family_invitations
Revises: 0002_add_can_use_private_docs
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_add_family_invitations"
down_revision: Union[str, None] = "0002_add_can_use_private_docs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "family_invitations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("family_id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("invited_by", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')",
            name="ck_family_invitation_status",
        ),
        sa.ForeignKeyConstraint(["family_id"], ["families.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["invited_by"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_family_invitations_email_status",
        "family_invitations",
        ["email", "status"],
        unique=False,
    )
    op.create_index(
        "ix_family_invitations_family_id",
        "family_invitations",
        ["family_id"],
        unique=False,
    )
    op.create_index(
        "uq_family_invitation_pending",
        "family_invitations",
        ["family_id", "email"],
        unique=True,
        postgresql_where=sa.text("status = 'PENDING'"),
    )


def downgrade() -> None:
    op.drop_index("uq_family_invitation_pending", table_name="family_invitations")
    op.drop_index("ix_family_invitations_family_id", table_name="family_invitations")
    op.drop_index("ix_family_invitations_email_status", table_name="family_invitations")
    op.drop_table("family_invitations")
