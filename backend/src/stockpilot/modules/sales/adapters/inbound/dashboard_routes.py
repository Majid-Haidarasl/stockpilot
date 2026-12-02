"""Limited tenant dashboard read API."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from stockpilot.modules.access.public import ActorContext, require_actor
from stockpilot.modules.sales.adapters.outbound.dashboard_queries import (
    DashboardQueries,
    previous_range,
)
from stockpilot.platform.http.problems import problem
from stockpilot.platform.persistence.uow import UnitOfWork

router = APIRouter(tags=["dashboard"])

_STATUSES = ("DRAFT", "RESERVED", "CONFIRMED", "SHIPPED", "CANCELLED", "EXPIRED")


class MoneyOut(BaseModel):
    amount: str
    currency: str = "IRR"


class LowStockItemOut(BaseModel):
    product_id: str
    sku: str
    title: str
    available: int
    stock_warning_threshold: int


class PreviousPeriodOut(BaseModel):
    order_count: int
    shipped_total: MoneyOut


class OrdersOverTimePointOut(BaseModel):
    day: str = Field(description="Gregorian YYYY-MM-DD in Asia/Tehran")
    count: int


class DashboardRecentOrderOut(BaseModel):
    id: str
    order_number: int
    customer_name: str
    status: str
    total: MoneyOut
    created_at: datetime


class DashboardOut(BaseModel):
    order_counts_by_status: dict[str, int] = Field(
        description="Counts for each order status in the selected created_at range",
    )
    order_count: int
    shipped_total: MoneyOut
    previous: PreviousPeriodOut
    orders_over_time: list[OrdersOverTimePointOut]
    recent_orders: list[DashboardRecentOrderOut]
    low_stock: list[LowStockItemOut]
    range_from: datetime
    range_to: datetime


@router.get("/api/v1/tenants/{tenant_id}/dashboard")
def get_dashboard(
    tenant_id: UUID,
    actor: Annotated[ActorContext, Depends(require_actor)],
    range_from: Annotated[datetime, Query(alias="from")],
    range_to: Annotated[datetime, Query(alias="to")],
) -> DashboardOut | Any:
    if not actor.can_view_orders():
        return problem(status=403, code="FORBIDDEN", title="Forbidden")
    if range_from > range_to:
        return problem(
            status=422,
            code="VALIDATION_ERROR",
            title="Invalid date range",
            detail="from must be less than or equal to to",
        )

    prev_from, prev_to = previous_range(range_from, range_to)

    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        queries = DashboardQueries(uow.connection)
        counts = queries.order_counts_by_status(tenant_id, range_from=range_from, range_to=range_to)
        shipped_amount = queries.shipped_total_rial(
            tenant_id, range_from=range_from, range_to=range_to
        )
        prev_counts = queries.order_counts_by_status(
            tenant_id, range_from=prev_from, range_to=prev_to
        )
        prev_shipped = queries.shipped_total_rial(tenant_id, range_from=prev_from, range_to=prev_to)
        over_time = queries.orders_over_time(tenant_id, range_from=range_from, range_to=range_to)
        recent = queries.recent_orders(tenant_id, range_from=range_from, range_to=range_to, limit=5)
        low = queries.products_below_threshold(tenant_id)

    order_count = sum(counts[s] for s in _STATUSES)
    prev_order_count = sum(prev_counts[s] for s in _STATUSES)

    return DashboardOut(
        order_counts_by_status=counts,
        order_count=order_count,
        shipped_total=MoneyOut(amount=str(shipped_amount), currency="IRR"),
        previous=PreviousPeriodOut(
            order_count=prev_order_count,
            shipped_total=MoneyOut(amount=str(prev_shipped), currency="IRR"),
        ),
        orders_over_time=[
            OrdersOverTimePointOut(day=str(p["day"]), count=int(p["count"])) for p in over_time
        ],
        recent_orders=[
            DashboardRecentOrderOut(
                id=str(r["id"]),
                order_number=int(r["order_number"]),
                customer_name=str(r["customer_name"]),
                status=str(r["status"]),
                total=MoneyOut(amount=str(int(r["total_rial"])), currency="IRR"),
                created_at=r["created_at"],
            )
            for r in recent
        ],
        low_stock=[
            LowStockItemOut(
                product_id=str(row["product_id"]),
                sku=str(row["sku"]),
                title=str(row["title"]),
                available=int(row["available"]),
                stock_warning_threshold=int(row["stock_warning_threshold"]),
            )
            for row in low
        ],
        range_from=range_from,
        range_to=range_to,
    )
