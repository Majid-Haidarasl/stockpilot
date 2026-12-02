"""Per-tenant order_number counter under concurrent creates."""

from __future__ import annotations

import os
import threading
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, text

from stockpilot.modules.access.adapters.outbound.repo import AccessRepository
from stockpilot.modules.access.domain.models import Role
from stockpilot.modules.catalog.adapters.outbound.repo import CatalogRepository
from stockpilot.modules.sales.adapters.outbound.customer_repo import CustomerRepository
from stockpilot.modules.sales.adapters.outbound.order_repo import OrderRepository
from stockpilot.modules.sales.domain.order import Order, OrderLine
from stockpilot.platform.persistence.uow import UnitOfWork

pytestmark = pytest.mark.skipif(
    not os.environ.get("STOCKPILOT_DATABASE_URL")
    or not os.environ.get("STOCKPILOT_MIGRATION_DATABASE_URL"),
    reason="Database URLs not configured",
)


def _seed_tenant(slug_prefix: str) -> tuple[UUID, UUID, UUID, UUID]:
    migrator = create_engine(os.environ["STOCKPILOT_MIGRATION_DATABASE_URL"], pool_pre_ping=True)
    with UnitOfWork(engine=migrator) as uow:
        access = AccessRepository(uow.connection)
        tenant_id = access.ensure_tenant(slug=f"{slug_prefix}-{uuid4().hex[:8]}", name="ON Org")
        user_id = access.upsert_user(
            issuer="test-issuer",
            subject=f"on-{uuid4()}",
            email=f"on-{uuid4().hex}@test",
            display_name="Order Number",
        )
        access.ensure_membership(tenant_id=tenant_id, user_id=user_id, role=Role.SALES)
        customer = CustomerRepository(uow.connection).create_customer(
            tenant_id=tenant_id, name="C", phone=None, email=None, notes=None
        )
        product = CatalogRepository(uow.connection).create_product(
            tenant_id=tenant_id,
            sku=f"ON-{uuid4().hex[:6]}",
            title="P",
            unit_price_rial=1000,
            is_active=True,
        )
    return tenant_id, user_id, UUID(str(customer["id"])), UUID(str(product["id"]))


def _create_one(
    *,
    tenant_id: UUID,
    user_id: UUID,
    customer_id: UUID,
    product_id: UUID,
    barrier: threading.Barrier,
) -> int:
    runtime = create_engine(os.environ["STOCKPILOT_DATABASE_URL"], pool_pre_ping=True)
    barrier.wait(timeout=15)
    with UnitOfWork(engine=runtime, user_id=user_id, tenant_id=tenant_id, role="sales") as uow:
        orders = OrderRepository(uow.connection)
        order = Order.new_draft(
            tenant_id=tenant_id,
            customer_id=customer_id,
            lines=[
                OrderLine(
                    id=uuid4(),
                    product_id=product_id,
                    quantity=1,
                    product_sku="SKU",
                    product_title="P",
                    unit_price_rial=1000,
                )
            ],
        )
        orders.insert_order(order)
        assert order.order_number is not None
        return int(order.order_number)


def test_parallel_creates_unique_gap_tolerant_numbers() -> None:
    tenant_id, user_id, customer_id, product_id = _seed_tenant("onc")
    workers = 12
    barrier = threading.Barrier(workers)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        numbers = list(
            pool.map(
                lambda _: _create_one(
                    tenant_id=tenant_id,
                    user_id=user_id,
                    customer_id=customer_id,
                    product_id=product_id,
                    barrier=barrier,
                ),
                range(workers),
            )
        )

    assert len(numbers) == workers
    assert len(set(numbers)) == workers
    assert min(numbers) >= 1
    # Gap-tolerant: max may be > workers if retries happened; uniqueness is the contract.
    assert max(numbers) >= workers


def test_two_tenants_each_start_from_one() -> None:
    t1, u1, c1, p1 = _seed_tenant("ona")
    t2, u2, c2, p2 = _seed_tenant("onb")
    runtime = create_engine(os.environ["STOCKPILOT_DATABASE_URL"], pool_pre_ping=True)

    def create(tenant_id: UUID, user_id: UUID, customer_id: UUID, product_id: UUID) -> int:
        with UnitOfWork(engine=runtime, user_id=user_id, tenant_id=tenant_id, role="sales") as uow:
            orders = OrderRepository(uow.connection)
            order = Order.new_draft(
                tenant_id=tenant_id,
                customer_id=customer_id,
                lines=[
                    OrderLine(
                        id=uuid4(),
                        product_id=product_id,
                        quantity=1,
                        product_sku="SKU",
                        product_title="P",
                        unit_price_rial=1000,
                    )
                ],
            )
            orders.insert_order(order)
            assert order.order_number is not None
            return int(order.order_number)

    assert create(t1, u1, c1, p1) == 1
    assert create(t2, u2, c2, p2) == 1
    assert create(t1, u1, c1, p1) == 2

    migrator = create_engine(os.environ["STOCKPILOT_MIGRATION_DATABASE_URL"], pool_pre_ping=True)
    with UnitOfWork(engine=migrator) as uow:
        rows = (
            uow.connection.execute(
                text(
                    """
                    SELECT tenant_id::text, last_value
                    FROM sales.order_number_counters
                    WHERE tenant_id IN (:t1, :t2)
                    ORDER BY last_value DESC
                    """
                ),
                {"t1": str(t1), "t2": str(t2)},
            )
            .mappings()
            .all()
        )
    by_tenant = {str(r["tenant_id"]): int(r["last_value"]) for r in rows}
    assert by_tenant[str(t1)] == 2
    assert by_tenant[str(t2)] == 1
