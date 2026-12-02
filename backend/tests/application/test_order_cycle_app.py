"""Application-level tests for OrderCycle using in-memory ports (no database)."""

from __future__ import annotations

import copy
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest

from stockpilot.modules.inventory.public import (
    AllocateStock,
    ConsumeStock,
    InactiveProduct,
    InsufficientStock,
    ReleaseStock,
    ReserveStock,
    StockShortfall,
)
from stockpilot.modules.sales.application.order_cycle import (
    OrderCycle,
    OrderNotFound,
    VersionConflict,
)
from stockpilot.modules.sales.domain.order import (
    InvalidOrderState,
    Order,
    OrderLine,
    OrderStatus,
)
from stockpilot.platform.time.clock import FixedClock

T0 = datetime(2026, 1, 1, 10, 0, tzinfo=UTC)


class InMemoryOrders:
    def __init__(self) -> None:
        self.orders: dict[UUID, Order] = {}
        self.products: dict[UUID, dict[str, Any]] = {}
        self.audit: list[dict[str, Any]] = []
        self.fail_save = False

    def get_order_for_update(self, tenant_id: UUID, order_id: UUID) -> Order | None:
        order = self.orders.get(order_id)
        if order is None or order.tenant_id != tenant_id:
            return None
        return copy.deepcopy(order)

    def lock_products_for_update(
        self, tenant_id: UUID, product_ids: list[UUID]
    ) -> list[dict[str, Any]]:
        return [self.products[pid] for pid in sorted(product_ids, key=str)]

    def save_order(self, order: Order, *, expected_version: int) -> bool:
        current = self.orders[order.id]
        if self.fail_save or current.version != expected_version:
            return False
        self.orders[order.id] = copy.deepcopy(order)
        return True

    def write_audit(self, **kwargs: Any) -> None:
        self.audit.append(kwargs)


class InMemoryInventory:
    def __init__(self, available: dict[UUID, int]) -> None:
        self.available = dict(available)
        self.reservations: dict[UUID, tuple[UUID, dict[UUID, int], str]] = {}
        self.calls: list[str] = []

    def reservation_id_for_order(self, tenant_id: UUID, order_id: UUID) -> UUID | None:
        for rid, (oid, _items, _status) in self.reservations.items():
            if oid == order_id:
                return rid
        return None

    def reserve_all(self, command: ReserveStock) -> UUID:
        self.calls.append("reserve")
        short = [
            StockShortfall(sku=i.sku, requested=i.quantity, available=self.available[i.product_id])
            for i in command.items
            if i.quantity > self.available[i.product_id]
        ]
        if short:
            raise InsufficientStock(short)
        for i in command.items:
            self.available[i.product_id] -= i.quantity
        rid = uuid4()
        self.reservations[rid] = (
            command.order_id,
            {i.product_id: i.quantity for i in command.items},
            "HELD",
        )
        return rid

    def allocate(self, command: AllocateStock) -> None:
        self.calls.append("allocate")
        oid, items, _ = self.reservations[command.reservation_id]
        self.reservations[command.reservation_id] = (oid, items, "ALLOCATED")

    def release(self, command: ReleaseStock) -> None:
        self.calls.append("release_expired" if command.as_expired else "release")
        oid, items, _ = self.reservations[command.reservation_id]
        for pid, qty in items.items():
            self.available[pid] += qty
        self.reservations[command.reservation_id] = (oid, items, "RELEASED")

    def consume(self, command: ConsumeStock) -> None:
        self.calls.append("consume")
        oid, items, _ = self.reservations[command.reservation_id]
        self.reservations[command.reservation_id] = (oid, items, "CONSUMED")


class InMemoryEvents:
    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []

    def enqueue(self, **kwargs: Any) -> UUID:
        self.events.append(kwargs)
        return uuid4()


def _setup(stock: int = 10, active: bool = True) -> tuple[Any, ...]:
    tenant = uuid4()
    product = uuid4()
    orders = InMemoryOrders()
    orders.products[product] = {
        "id": product,
        "sku": "SKU-1",
        "title": "Item",
        "unit_price_rial": 12_000,
        "currency": "IRR",
        "is_active": active,
    }
    line = OrderLine(
        id=uuid4(),
        product_id=product,
        quantity=3,
        product_sku="SKU-1",
        product_title="Item",
        unit_price_rial=1,
    )
    order = Order.new_draft(tenant_id=tenant, customer_id=uuid4(), lines=[line])
    orders.orders[order.id] = order
    inventory = InMemoryInventory({product: stock})
    events = InMemoryEvents()
    clock = FixedClock(T0)
    cycle = OrderCycle(orders=orders, inventory=inventory, events=events, clock=clock)
    return cycle, orders, inventory, events, clock, tenant, order, product


def test_full_happy_path_reserve_confirm_ship() -> None:
    cycle, orders, inventory, events, _clock, tenant, order, product = _setup()
    actor = uuid4()
    r = cycle.reserve(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=1)
    assert r.order.status == OrderStatus.RESERVED
    # price is frozen from the catalog snapshot at reserve time
    assert r.order.lines[0].unit_price_rial == 12_000
    assert inventory.available[product] == 7
    c = cycle.confirm(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=2)
    assert c.order.status == OrderStatus.CONFIRMED
    s = cycle.ship(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=3)
    assert s.order.status == OrderStatus.SHIPPED
    assert inventory.calls == ["reserve", "allocate", "consume"]
    assert [e["event_type"] for e in events.events] == [
        "OrderReserved",
        "OrderConfirmed",
        "OrderShipped",
    ]
    assert [a["action_type"] for a in orders.audit] == [
        "order.reserved",
        "order.confirmed",
        "order.shipped",
    ]


def test_reserve_insufficient_stock_writes_nothing() -> None:
    cycle, orders, inventory, events, _c, tenant, order, _p = _setup(stock=2)
    with pytest.raises(InsufficientStock):
        cycle.reserve(
            tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1
        )
    assert orders.orders[order.id].status == OrderStatus.DRAFT
    assert events.events == [] and orders.audit == []


def test_reserve_inactive_product_rejected() -> None:
    cycle, _o, inventory, _e, _c, tenant, order, _p = _setup(active=False)
    with pytest.raises(InactiveProduct):
        cycle.reserve(
            tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1
        )
    assert inventory.calls == []


def test_stale_version_conflicts() -> None:
    cycle, _o, _i, _e, _c, tenant, order, _p = _setup()
    with pytest.raises(VersionConflict):
        cycle.reserve(
            tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=99
        )


def test_save_conflict_raises_version_conflict() -> None:
    cycle, orders, _i, _e, _c, tenant, order, _p = _setup()
    orders.fail_save = True
    with pytest.raises(VersionConflict):
        cycle.reserve(
            tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1
        )


def test_other_tenant_cannot_see_order() -> None:
    cycle, _o, _i, _e, _c, _tenant, order, _p = _setup()
    with pytest.raises(OrderNotFound):
        cycle.reserve(
            tenant_id=uuid4(), order_id=order.id, actor_user_id=uuid4(), expected_version=1
        )


def test_cancel_reserved_releases_stock_and_second_cancel_is_noop() -> None:
    cycle, _o, inventory, events, _c, tenant, order, product = _setup()
    actor = uuid4()
    cycle.reserve(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=1)
    r = cycle.cancel(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=2)
    assert r.order.status == OrderStatus.CANCELLED
    assert inventory.available[product] == 10
    again = cycle.cancel(
        tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=3
    )
    assert again.order.status == OrderStatus.CANCELLED
    assert inventory.calls == ["reserve", "release"]
    assert [e["event_type"] for e in events.events][-1] == "OrderCancelled"


def test_cancel_draft_does_not_touch_inventory() -> None:
    cycle, _o, inventory, _e, _c, tenant, order, _p = _setup()
    r = cycle.cancel(tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1)
    assert r.order.status == OrderStatus.CANCELLED
    assert inventory.calls == []


def test_confirm_at_deadline_expires_and_returns_409() -> None:
    cycle, _o, inventory, events, clock, tenant, order, product = _setup()
    actor = uuid4()
    reserved = cycle.reserve(
        tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=1
    )
    assert reserved.order.expires_at is not None
    clock.set(reserved.order.expires_at)
    r = cycle.confirm(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=2)
    assert r.http_status == 409
    assert r.problem_code == "RESERVATION_EXPIRED"
    assert r.order.status == OrderStatus.EXPIRED
    assert inventory.available[product] == 10
    assert "release_expired" in inventory.calls
    assert events.events[-1]["event_type"] == "OrderExpired"


def test_confirm_one_second_before_deadline_succeeds() -> None:
    cycle, _o, _i, _e, clock, tenant, order, _p = _setup()
    actor = uuid4()
    reserved = cycle.reserve(
        tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=1
    )
    assert reserved.order.expires_at is not None
    clock.set(reserved.order.expires_at - timedelta(seconds=1))
    r = cycle.confirm(tenant_id=tenant, order_id=order.id, actor_user_id=actor, expected_version=2)
    assert r.order.status == OrderStatus.CONFIRMED


def test_confirm_already_expired_returns_409_without_side_effects() -> None:
    cycle, orders, inventory, _e, clock, tenant, order, _p = _setup()
    cycle.reserve(tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1)
    clock.advance(seconds=3600)
    cycle.expire(tenant_id=tenant, order_id=order.id)
    calls_before = list(inventory.calls)
    r = cycle.confirm(
        tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=3
    )
    assert r.http_status == 409 and r.order.status == OrderStatus.EXPIRED
    assert inventory.calls == calls_before
    assert orders.orders[order.id].status == OrderStatus.EXPIRED


def test_expire_non_reserved_is_noop() -> None:
    cycle, _o, inventory, events, _c, tenant, order, _p = _setup()
    r = cycle.expire(tenant_id=tenant, order_id=order.id)
    assert r.order.status == OrderStatus.DRAFT
    assert inventory.calls == [] and events.events == []


def test_confirm_from_draft_is_invalid() -> None:
    cycle, _o, _i, _e, _c, tenant, order, _p = _setup()
    with pytest.raises(InvalidOrderState):
        cycle.confirm(
            tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1
        )


def test_ship_without_reservation_is_not_found() -> None:
    cycle, _o, _i, _e, _c, tenant, order, _p = _setup()
    with pytest.raises(OrderNotFound):
        cycle.ship(tenant_id=tenant, order_id=order.id, actor_user_id=uuid4(), expected_version=1)
