"""SQL wiring for the order cycle application service.

The use cases live in ``stockpilot.modules.sales.application.order_cycle``; this
adapter only binds them to SQL repositories on one shared connection (ADR-002).
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy.engine import Connection

from stockpilot.modules.inventory.wiring import sql_inventory_commands
from stockpilot.modules.sales.adapters.outbound.order_repo import OrderRepository
from stockpilot.modules.sales.application.order_cycle import (
    CycleResult,
    OrderCycle,
    OrderNotFound,
    VersionConflict,
)
from stockpilot.platform.outbox.writer import enqueue
from stockpilot.platform.time.clock import Clock

__all__ = [
    "CycleResult",
    "OrderCycleService",
    "OrderNotFound",
    "OutboxEventPublisher",
    "VersionConflict",
]


class OutboxEventPublisher:
    """EventPublisherPort backed by the transactional outbox table."""

    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    def enqueue(
        self,
        *,
        tenant_id: UUID,
        event_type: str,
        event_version: str,
        aggregate_type: str,
        aggregate_id: UUID,
        payload: dict[str, Any],
    ) -> UUID:
        return enqueue(
            self._conn,
            tenant_id=tenant_id,
            event_type=event_type,
            event_version=event_version,
            aggregate_type=aggregate_type,
            aggregate_id=aggregate_id,
            payload=payload,
        )


class OrderCycleService(OrderCycle):
    """OrderCycle wired to SQL adapters sharing ``conn`` (caller commits)."""

    def __init__(self, conn: Connection, clock: Clock | None = None) -> None:
        super().__init__(
            orders=OrderRepository(conn),
            inventory=sql_inventory_commands(conn),
            events=OutboxEventPublisher(conn),
            clock=clock,
        )
