"""Add is_active to access.memberships.

Revision ID: 0018_membership_active
Revises: 0017_order_number
Create Date: 2026-11-25
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0018_membership_active"
down_revision: str | None = "0017_order_number"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE access.memberships
          ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE access.memberships DROP COLUMN IF EXISTS is_active")