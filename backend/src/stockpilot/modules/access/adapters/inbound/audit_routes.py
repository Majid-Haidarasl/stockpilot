"""Admin-only, tenant-scoped audit log API (read only)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from stockpilot.modules.access.adapters.inbound.deps import require_actor
from stockpilot.modules.access.adapters.outbound.audit_queries import (
    MAX_PAGE_SIZE,
    AuditFilter,
    AuditLogQueries,
)
from stockpilot.modules.access.domain.models import ActorContext, Role
from stockpilot.platform.http.problems import problem
from stockpilot.platform.persistence.uow import UnitOfWork

router = APIRouter(tags=["audit"])


class AuditEntryOut(BaseModel):
    id: str
    seq: int | None
    created_at: datetime
    action_type: str
    entity_type: str
    entity_id: str | None
    actor_user_id: str | None
    actor_email: str | None
    actor_display_name: str | None
    payload: dict[str, Any]


class AuditPageOut(BaseModel):
    items: list[AuditEntryOut]
    page: int
    page_size: int
    total: int
    action_types: list[str]


def _forbidden() -> Any:
    return problem(
        status=403,
        code="FORBIDDEN",
        title="دسترسی مجاز نیست",
        detail="فقط مدیر سازمان می‌تواند گزارش ممیزی را ببیند.",
    )


def _row_out(r: dict[str, Any]) -> AuditEntryOut:
    payload = r.get("payload_json") or {}
    return AuditEntryOut(
        id=str(r["id"]),
        seq=int(r["seq"]) if r.get("seq") is not None else None,
        created_at=r["created_at"],
        action_type=str(r["action_type"]),
        entity_type=str(r["entity_type"]),
        entity_id=str(r["entity_id"]) if r.get("entity_id") else None,
        actor_user_id=str(r["actor_user_id"]) if r.get("actor_user_id") else None,
        actor_email=r.get("actor_email"),
        actor_display_name=r.get("actor_display_name"),
        payload=payload if isinstance(payload, dict) else {"value": payload},
    )


@router.get(
    "/api/v1/tenants/{tenant_id}/audit-log",
    response_model=AuditPageOut,
    responses={403: {"description": "Not an admin"}},
)
def list_audit_log(
    tenant_id: UUID,
    actor: Annotated[ActorContext, Depends(require_actor)],
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = 25,
    action_type: Annotated[str | None, Query(max_length=100)] = None,
    action_prefix: Annotated[str | None, Query(max_length=50)] = None,
    entity_type: Annotated[str | None, Query(max_length=50)] = None,
    entity_id: UUID | None = None,
    actor_user_id: UUID | None = None,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
) -> AuditPageOut | Any:
    if actor.role != Role.ADMIN:
        return _forbidden()
    filters = AuditFilter(
        action_type=action_type or None,
        action_prefix=action_prefix or None,
        entity_type=entity_type or None,
        entity_id=entity_id,
        actor_user_id=actor_user_id,
        created_from=created_from,
        created_to=created_to,
    )
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        queries = AuditLogQueries(uow.connection)
        rows, total = queries.page(actor.tenant_id, filters, page=page, page_size=page_size)
        types = queries.action_types(actor.tenant_id)
    return AuditPageOut(
        items=[_row_out(r) for r in rows],
        page=page,
        page_size=page_size,
        total=total,
        action_types=types,
    )
