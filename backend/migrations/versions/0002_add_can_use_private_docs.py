"""add_can_use_private_docs

Revision ID: 0002_add_can_use_private_docs
Revises: 0001_initial_schema
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_add_can_use_private_docs"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "family_members",
        sa.Column("can_use_private_docs", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.execute("UPDATE family_members SET can_use_private_docs = TRUE WHERE role = 'OWNER'")


def downgrade() -> None:
    op.drop_column("family_members", "can_use_private_docs")
