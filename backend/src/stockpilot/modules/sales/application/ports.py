"""Outbound ports used by sales application services."""

from __future__ import annotations

from typing import Any, Protocol
from uuid import UUID

from stockpilot.modules.sales.domain.order import Order


class OrderRepositoryPort(Protocol):
    def get_order_for_update(self, tenant_id: UUID, order_id: UUID) -> Order | None: ...

    def lock_products_for_update(
        self, tenant_id: UUID, product_ids: list[UUID]
    ) -> list[dict[str, Any]]: ...

    def save_order(self, order: Order, *, expected_version: int) -> bool: ...

    def write_audit(
        self,
        *,
        tenant_id: UUID,
        actor_user_id: UUID | None,
        action_type: str,
        entity_id: UUID,
        payload: dict[str, Any],
    ) -> None: ...


class EventPublisherPort(Protocol):
    """Stages an integration event in the transactional outbox (no commit)."""

    def enqueue(
        self,
        *,
        tenant_id: UUID,
        event_type: str,
        event_version: str,
        aggregate_type: str,
        aggregate_id: UUID,
        payload: dict[str, Any],
    ) -> UUID: ...
