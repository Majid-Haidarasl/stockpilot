"""Application tests for inventory receipts/adjustments with an in-memory repository."""

from __future__ import annotations

from typing import Any
from uuid import UUID, uuid4

import pytest

from stockpilot.modules.inventory.application.stock_movements import (
    AdjustStock,
    MovementReferenceReused,
    NoPositionForNegativeAdjustment,
    ReceiveStock,
    StockMovements,
    StockProductNotFound,
)
from stockpilot.modules.inventory.domain.models import (
    DEFAULT_WAREHOUSE,
    InvalidQuantity,
    StockInvariantViolation,
    StockPosition,
)


class InMemoryStock:
    def __init__(self, products: set[UUID]) -> None:
        self.products = products
        self.positions: dict[tuple[UUID, UUID, str], StockPosition] = {}
        self.movements: list[dict[str, Any]] = []
        self.audit: list[dict[str, Any]] = []

    def product_exists(self, tenant_id: UUID, product_id: UUID) -> bool:
        return product_id in self.products

    def movement_exists(self, tenant_id: UUID, reference: str) -> bool:
        return any(m["reference"] == reference for m in self.movements)

    def get_position_for_update(
        self, tenant_id: UUID, product_id: UUID, warehouse_code: str = DEFAULT_WAREHOUSE
    ) -> StockPosition | None:
        return self.positions.get((tenant_id, product_id, warehouse_code))

    def ensure_position_for_update(
        self, *, tenant_id: UUID, product_id: UUID, warehouse_code: str = DEFAULT_WAREHOUSE
    ) -> StockPosition:
        key = (tenant_id, product_id, warehouse_code)
        if key not in self.positions:
            self.positions[key] = StockPosition(
                id=uuid4(),
                tenant_id=tenant_id,
                warehouse_code=warehouse_code,
                product_id=product_id,
                on_hand=0,
                reserved=0,
                version=1,
            )
        return self.positions[key]

    def save_position(self, position: StockPosition) -> None:
        self.positions[(position.tenant_id, position.product_id, position.warehouse_code)] = (
            position
        )

    def insert_movement(self, **kwargs: Any) -> None:
        self.movements.append(kwargs)

    def write_audit(self, **kwargs: Any) -> None:
        self.audit.append(kwargs)


T = uuid4()
P = uuid4()
ACTOR = uuid4()


def _svc() -> tuple[StockMovements, InMemoryStock]:
    repo = InMemoryStock({P})
    return StockMovements(repo), repo


def test_receipt_creates_position_movement_and_audit() -> None:
    svc, repo = _svc()
    pos = svc.receive(
        ReceiveStock(tenant_id=T, product_id=P, quantity=5, reference=" R-1 ", actor_user_id=ACTOR)
    )
    assert pos.on_hand == 5
    assert repo.movements[0]["reference"] == "R-1"
    assert repo.movements[0]["physical_delta"] == 5
    assert repo.audit[0]["action_type"] == "inventory.receipt"


def test_receipt_reference_reuse_is_rejected() -> None:
    svc, repo = _svc()
    cmd = ReceiveStock(tenant_id=T, product_id=P, quantity=5, reference="R-1", actor_user_id=ACTOR)
    svc.receive(cmd)
    with pytest.raises(MovementReferenceReused):
        svc.receive(cmd)
    assert len(repo.movements) == 1


def test_receipt_unknown_product() -> None:
    svc, _ = _svc()
    with pytest.raises(StockProductNotFound):
        svc.receive(
            ReceiveStock(
                tenant_id=T, product_id=uuid4(), quantity=1, reference="X", actor_user_id=ACTOR
            )
        )


def test_receipt_non_positive_quantity() -> None:
    svc, _ = _svc()
    with pytest.raises(InvalidQuantity):
        svc.receive(
            ReceiveStock(tenant_id=T, product_id=P, quantity=0, reference="X", actor_user_id=ACTOR)
        )


def test_negative_adjustment_without_position_is_rejected() -> None:
    svc, repo = _svc()
    with pytest.raises(NoPositionForNegativeAdjustment):
        svc.adjust(
            AdjustStock(tenant_id=T, product_id=P, quantity=-1, reason="loss", actor_user_id=ACTOR)
        )
    assert repo.positions == {}


def test_adjustment_cannot_go_below_zero() -> None:
    svc, _ = _svc()
    svc.receive(
        ReceiveStock(tenant_id=T, product_id=P, quantity=2, reference="R", actor_user_id=ACTOR)
    )
    with pytest.raises(StockInvariantViolation):
        svc.adjust(
            AdjustStock(tenant_id=T, product_id=P, quantity=-3, reason="loss", actor_user_id=ACTOR)
        )


def test_positive_adjustment_creates_position_and_optional_reference() -> None:
    svc, repo = _svc()
    pos = svc.adjust(
        AdjustStock(
            tenant_id=T,
            product_id=P,
            quantity=4,
            reason=" count ",
            actor_user_id=ACTOR,
            reference="ADJ-1",
        )
    )
    assert pos.on_hand == 4
    assert repo.movements[0]["reason"] == "count"
    with pytest.raises(MovementReferenceReused):
        svc.adjust(
            AdjustStock(
                tenant_id=T,
                product_id=P,
                quantity=1,
                reason="again",
                actor_user_id=ACTOR,
                reference="ADJ-1",
            )
        )


def test_adjustment_without_reference_can_repeat() -> None:
    svc, repo = _svc()
    for _ in range(2):
        svc.adjust(
            AdjustStock(tenant_id=T, product_id=P, quantity=1, reason="count", actor_user_id=ACTOR)
        )
    assert len(repo.movements) == 2


def test_adjustment_unknown_product() -> None:
    svc, _ = _svc()
    with pytest.raises(StockProductNotFound):
        svc.adjust(
            AdjustStock(
                tenant_id=T, product_id=uuid4(), quantity=1, reason="x", actor_user_id=ACTOR
            )
        )
