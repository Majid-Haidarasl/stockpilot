"""Inventory HTTP API."""

from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel, Field

from stockpilot.modules.access.public import ActorContext, require_actor, require_csrf
from stockpilot.modules.inventory.adapters.outbound.repo import InventoryRepository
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
)
from stockpilot.platform.http.idempotent import IdempotencyGate, invalid_key, missing_key_problem
from stockpilot.platform.http.problems import problem
from stockpilot.platform.persistence.uow import UnitOfWork

router = APIRouter(tags=["inventory"])


class InventoryItemOut(BaseModel):
    product_id: str
    sku: str
    title: str
    warehouse_code: str
    on_hand: int
    reserved: int
    available: int
    stock_warning_threshold: int
    # When has_position is false, version is 0 and must not be used for writes.
    version: int
    has_position: bool = True


class MovementOut(BaseModel):
    id: str
    product_id: str
    sku: str
    title: str
    physical_delta: int
    reserved_delta: int
    reason: str
    reference: str | None
    created_at: str


class ReceiptBody(BaseModel):
    product_id: str
    quantity: int = Field(gt=0, le=1_000_000_000)
    reference: str = Field(min_length=1, max_length=200)
    warehouse_code: str = Field(default=DEFAULT_WAREHOUSE, max_length=64)


class AdjustmentBody(BaseModel):
    product_id: str
    quantity: int = Field(ge=-1_000_000_000, le=1_000_000_000)
    reason: str = Field(min_length=1, max_length=500)
    reference: str | None = Field(default=None, max_length=200)
    warehouse_code: str = Field(default=DEFAULT_WAREHOUSE, max_length=64)


def _position_out(row: dict[str, Any]) -> InventoryItemOut:
    on_hand = int(row["on_hand"])
    reserved = int(row["reserved"])
    has_position = bool(row.get("has_position", True))
    version = int(row["version"]) if has_position else 0
    return InventoryItemOut(
        product_id=str(row["product_id"]),
        sku=str(row["sku"]),
        title=str(row["title"]),
        warehouse_code=str(row["warehouse_code"]),
        on_hand=on_hand,
        reserved=reserved,
        available=on_hand - reserved,
        stock_warning_threshold=int(row["stock_warning_threshold"]),
        version=version,
        has_position=has_position,
    )


@router.get("/api/v1/tenants/{tenant_id}/inventory")
def list_inventory(
    tenant_id: UUID,
    actor: Annotated[ActorContext, Depends(require_actor)],
) -> list[InventoryItemOut]:
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        rows = InventoryRepository(uow.connection).list_positions(tenant_id)
    return [_position_out(r) for r in rows]


@router.get("/api/v1/tenants/{tenant_id}/inventory/movements")
def list_movements(
    tenant_id: UUID,
    actor: Annotated[ActorContext, Depends(require_actor)],
    product_id: Annotated[UUID | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[MovementOut]:
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        rows = InventoryRepository(uow.connection).list_movements(
            tenant_id, product_id=product_id, limit=limit
        )
    return [
        MovementOut(
            id=str(r["id"]),
            product_id=str(r["product_id"]),
            sku=str(r["sku"]),
            title=str(r["title"]),
            physical_delta=int(r["physical_delta"]),
            reserved_delta=int(r["reserved_delta"]),
            reason=str(r["reason"]),
            reference=r.get("reference"),
            created_at=r["created_at"].isoformat(),
        )
        for r in rows
    ]


def _movement_problem(exc: Exception, *, kind: str) -> Any:
    if isinstance(exc, StockProductNotFound):
        return problem(status=404, code="NOT_FOUND", title="Not found")
    if isinstance(exc, MovementReferenceReused):
        return problem(
            status=409,
            code="IDEMPOTENCY_KEY_REUSED",
            title=f"{kind} reference already used",
        )
    if isinstance(exc, NoPositionForNegativeAdjustment):
        return problem(
            status=409,
            code="STOCK_INVARIANT",
            title="برای این کالا هنوز موقعیت موجودی وجود ندارد. ابتدا رسید ثبت کنید.",
        )
    return problem(status=409, code="STOCK_INVARIANT", title=str(exc))


_MOVEMENT_ERRORS = (
    StockProductNotFound,
    MovementReferenceReused,
    NoPositionForNegativeAdjustment,
    InvalidQuantity,
    StockInvariantViolation,
)


@router.post("/api/v1/tenants/{tenant_id}/inventory/receipts", status_code=201)
def create_receipt(
    tenant_id: UUID,
    body: ReceiptBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> InventoryItemOut | Any:
    if not actor.can_manage_inventory():
        return problem(status=403, code="FORBIDDEN", title="Forbidden")
    try:
        product_uuid = UUID(body.product_id)
    except ValueError:
        return problem(status=422, code="INVALID_PRODUCT", title="Invalid product id")
    if invalid_key(idempotency_key):
        return missing_key_problem()
    assert idempotency_key is not None

    try:
        with UnitOfWork(
            user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value
        ) as uow:
            gate = IdempotencyGate(
                uow.connection,
                tenant_id=tenant_id,
                user_id=actor.user_id,
                operation="inventory.receipt",
                key=idempotency_key,
                method="POST",
                path=f"/api/v1/tenants/{tenant_id}/inventory/receipts",
                body=body.model_dump(mode="json"),
            )
            early = gate.begin()
            if early is not None:
                return early
            repo = InventoryRepository(uow.connection)
            StockMovements(repo).receive(
                ReceiveStock(
                    tenant_id=tenant_id,
                    product_id=product_uuid,
                    quantity=body.quantity,
                    reference=body.reference,
                    actor_user_id=actor.user_id,
                    warehouse_code=body.warehouse_code,
                )
            )
            rows = repo.list_positions(tenant_id)
            match = next((r for r in rows if str(r["product_id"]) == str(product_uuid)), None)
            if match is None:
                return problem(status=500, code="INTERNAL", title="Position missing after receipt")
            return gate.respond(status=201, body=_position_out(match).model_dump(mode="json"))
    except _MOVEMENT_ERRORS as exc:
        return _movement_problem(exc, kind="Receipt")


@router.post("/api/v1/tenants/{tenant_id}/inventory/adjustments", status_code=201)
def create_adjustment(
    tenant_id: UUID,
    body: AdjustmentBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> InventoryItemOut | Any:
    if not actor.can_manage_inventory():
        return problem(status=403, code="FORBIDDEN", title="Forbidden")
    if body.quantity == 0:
        return problem(status=422, code="INVALID_QUANTITY", title="Quantity cannot be zero")
    try:
        product_uuid = UUID(body.product_id)
    except ValueError:
        return problem(status=422, code="INVALID_PRODUCT", title="Invalid product id")
    if invalid_key(idempotency_key):
        return missing_key_problem()
    assert idempotency_key is not None

    try:
        with UnitOfWork(
            user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value
        ) as uow:
            gate = IdempotencyGate(
                uow.connection,
                tenant_id=tenant_id,
                user_id=actor.user_id,
                operation="inventory.adjustment",
                key=idempotency_key,
                method="POST",
                path=f"/api/v1/tenants/{tenant_id}/inventory/adjustments",
                body=body.model_dump(mode="json"),
            )
            early = gate.begin()
            if early is not None:
                return early
            repo = InventoryRepository(uow.connection)
            StockMovements(repo).adjust(
                AdjustStock(
                    tenant_id=tenant_id,
                    product_id=product_uuid,
                    quantity=body.quantity,
                    reason=body.reason,
                    actor_user_id=actor.user_id,
                    reference=body.reference,
                    warehouse_code=body.warehouse_code,
                )
            )
            rows = repo.list_positions(tenant_id)
            match = next((r for r in rows if str(r["product_id"]) == str(product_uuid)), None)
            if match is None:
                return problem(
                    status=500, code="INTERNAL", title="Position missing after adjustment"
                )
            return gate.respond(status=201, body=_position_out(match).model_dump(mode="json"))
    except _MOVEMENT_ERRORS as exc:
        return _movement_problem(exc, kind="Adjustment")
