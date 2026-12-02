"""Inventory application use cases: goods receipt and manual adjustment.

The caller owns the unit of work (commit/rollback). Repositories are ports so the
rules can be unit tested without a database.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol
from uuid import UUID

from stockpilot.modules.inventory.domain.models import DEFAULT_WAREHOUSE, StockPosition


class StockProductNotFound(Exception):
    """Product does not exist in the caller's tenant."""


class MovementReferenceReused(Exception):
    """A receipt/adjustment reference (business idempotency key) was already used."""


class NoPositionForNegativeAdjustment(Exception):
    """A negative adjustment was requested for a product that has never been received."""


class StockRepositoryPort(Protocol):
    def product_exists(self, tenant_id: UUID, product_id: UUID) -> bool: ...

    def movement_exists(self, tenant_id: UUID, reference: str) -> bool: ...

    def get_position_for_update(
        self, tenant_id: UUID, product_id: UUID, warehouse_code: str = ...
    ) -> StockPosition | None: ...

    def ensure_position_for_update(
        self, *, tenant_id: UUID, product_id: UUID, warehouse_code: str = ...
    ) -> StockPosition: ...

    def save_position(self, position: StockPosition) -> None: ...

    def insert_movement(
        self,
        *,
        tenant_id: UUID,
        product_id: UUID,
        physical_delta: int,
        reserved_delta: int,
        reason: str,
        reference: str | None,
        actor_user_id: UUID | None,
        warehouse_code: str = ...,
    ) -> Any: ...

    def write_audit(
        self,
        *,
        tenant_id: UUID,
        actor_user_id: UUID | None,
        action_type: str,
        entity_id: UUID,
        payload: dict[str, Any],
    ) -> None: ...


@dataclass(frozen=True, slots=True)
class ReceiveStock:
    tenant_id: UUID
    product_id: UUID
    quantity: int
    reference: str
    actor_user_id: UUID
    warehouse_code: str = DEFAULT_WAREHOUSE


@dataclass(frozen=True, slots=True)
class AdjustStock:
    tenant_id: UUID
    product_id: UUID
    quantity: int
    reason: str
    actor_user_id: UUID
    reference: str | None = None
    warehouse_code: str = DEFAULT_WAREHOUSE


class StockMovements:
    def __init__(self, repo: StockRepositoryPort) -> None:
        self._repo = repo

    def receive(self, cmd: ReceiveStock) -> StockPosition:
        reference = cmd.reference.strip()
        warehouse = cmd.warehouse_code.strip() or DEFAULT_WAREHOUSE
        if not self._repo.product_exists(cmd.tenant_id, cmd.product_id):
            raise StockProductNotFound()
        if self._repo.movement_exists(cmd.tenant_id, reference):
            raise MovementReferenceReused()
        position = self._repo.ensure_position_for_update(
            tenant_id=cmd.tenant_id, product_id=cmd.product_id, warehouse_code=warehouse
        )
        delta = position.apply_receipt(cmd.quantity)
        self._record(
            position,
            tenant_id=cmd.tenant_id,
            product_id=cmd.product_id,
            delta=delta,
            reason="receipt",
            reference=reference,
            actor_user_id=cmd.actor_user_id,
            action_type="inventory.receipt",
            quantity=cmd.quantity,
        )
        return position

    def adjust(self, cmd: AdjustStock) -> StockPosition:
        reference = cmd.reference.strip() if cmd.reference else None
        warehouse = cmd.warehouse_code.strip() or DEFAULT_WAREHOUSE
        if not self._repo.product_exists(cmd.tenant_id, cmd.product_id):
            raise StockProductNotFound()
        if reference and self._repo.movement_exists(cmd.tenant_id, reference):
            raise MovementReferenceReused()
        position = self._repo.get_position_for_update(cmd.tenant_id, cmd.product_id, warehouse)
        if position is None:
            if cmd.quantity < 0:
                raise NoPositionForNegativeAdjustment()
            position = self._repo.ensure_position_for_update(
                tenant_id=cmd.tenant_id, product_id=cmd.product_id, warehouse_code=warehouse
            )
        delta = position.apply_adjustment(cmd.quantity)
        self._record(
            position,
            tenant_id=cmd.tenant_id,
            product_id=cmd.product_id,
            delta=delta,
            reason=cmd.reason.strip(),
            reference=reference,
            actor_user_id=cmd.actor_user_id,
            action_type="inventory.adjustment",
            quantity=cmd.quantity,
        )
        return position

    def _record(
        self,
        position: StockPosition,
        *,
        tenant_id: UUID,
        product_id: UUID,
        delta: int,
        reason: str,
        reference: str | None,
        actor_user_id: UUID,
        action_type: str,
        quantity: int,
    ) -> None:
        self._repo.save_position(position)
        self._repo.insert_movement(
            tenant_id=tenant_id,
            product_id=product_id,
            physical_delta=delta,
            reserved_delta=0,
            reason=reason,
            reference=reference,
            actor_user_id=actor_user_id,
            warehouse_code=position.warehouse_code,
        )
        self._repo.write_audit(
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
            action_type=action_type,
            entity_id=position.id,
            payload={"product_id": str(product_id), "quantity": quantity},
        )
