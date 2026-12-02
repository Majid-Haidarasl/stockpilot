"""Per-tenant order_number via sales.order_number_counters.

Revision ID: 0017_order_number
Revises: 0016_customer_address
Create Date: 2026-11-25
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0017_order_number"
down_revision: str | None = "0016_customer_address"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE sales.order_number_counters (
            tenant_id UUID PRIMARY KEY REFERENCES access.tenants(id),
            last_value BIGINT NOT NULL CHECK (last_value >= 0)
        )
        """
    )
    op.execute(
        """
        GRANT SELECT, INSERT, UPDATE ON sales.order_number_counters TO stockpilot_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON sales.order_number_counters
          TO stockpilot_migrator;
        """
    )
    op.execute("ALTER TABLE sales.order_number_counters ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE sales.order_number_counters FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY tenant_isolation ON sales.order_number_counters
          FOR ALL TO stockpilot_app
          USING (tenant_id::text = NULLIF(current_setting('app.tenant_id', true), ''))
          WITH CHECK (tenant_id::text = NULLIF(current_setting('app.tenant_id', true), ''))
        """
    )
    op.execute(
        """
        CREATE POLICY migrator_all ON sales.order_number_counters
          FOR ALL TO stockpilot_migrator
          USING (true) WITH CHECK (true)
        """
    )

    # Nullable first for backfill, then enforce NOT NULL + unique.
    op.execute("ALTER TABLE sales.orders ADD COLUMN order_number BIGINT")
    op.execute(
        """
        WITH numbered AS (
          SELECT id,
                 tenant_id,
                 ROW_NUMBER() OVER (
                   PARTITION BY tenant_id ORDER BY created_at ASC, id ASC
                 ) AS n
          FROM sales.orders
        )
        UPDATE sales.orders o
        SET order_number = numbered.n
        FROM numbered
        WHERE o.id = numbered.id AND o.tenant_id = numbered.tenant_id
        """
    )
    op.execute(
        """
        INSERT INTO sales.order_number_counters (tenant_id, last_value)
        SELECT tenant_id, COALESCE(MAX(order_number), 0)
        FROM sales.orders
        GROUP BY tenant_id
        ON CONFLICT (tenant_id) DO UPDATE
          SET last_value = EXCLUDED.last_value
        """
    )
    # Tenants with no orders yet do not need a counter row (allocated on first create).
    op.execute("ALTER TABLE sales.orders ALTER COLUMN order_number SET NOT NULL")
    op.execute(
        """
        ALTER TABLE sales.orders
          ADD CONSTRAINT uq_sales_orders_tenant_order_number
          UNIQUE (tenant_id, order_number)
        """
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE sales.orders DROP CONSTRAINT IF EXISTS uq_sales_orders_tenant_order_number"
    )
    op.execute("ALTER TABLE sales.orders DROP COLUMN IF EXISTS order_number")
    op.execute("DROP TABLE IF EXISTS sales.order_number_counters CASCADE")
