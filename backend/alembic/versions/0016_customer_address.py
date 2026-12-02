"""Optional customer address fields.

Revision ID: 0016_customer_address
Revises: 0015_backup_heartbeat
Create Date: 2026-11-25
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0016_customer_address"
down_revision: str | None = "0015_backup_heartbeat"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Column add only — existing ENABLE/FORCE RLS + tenant_isolation policies cover new cols.
    op.execute(
        """
        ALTER TABLE sales.customers
          ADD COLUMN address_line TEXT,
          ADD COLUMN city TEXT,
          ADD COLUMN postal_code TEXT
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE sales.customers
          DROP COLUMN IF EXISTS postal_code,
          DROP COLUMN IF EXISTS city,
          DROP COLUMN IF EXISTS address_line
        """
    )
