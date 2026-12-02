"""Read side of platform.audit_log for the tenant admin audit view.

Rows are tenant-scoped twice: by the explicit ``tenant_id`` filter and by
FORCE RLS on ``platform.audit_log`` (the UoW sets ``app.tenant_id``).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import Connection

MAX_PAGE_SIZE = 100


@dataclass(frozen=True)
class AuditFilter:
    action_type: str | None = None
    action_prefix: str | None = None
    entity_type: str | None = None
    entity_id: UUID | None = None
    actor_user_id: UUID | None = None
    created_from: datetime | None = None
    created_to: datetime | None = None


class AuditLogQueries:
    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    def _where(self, tenant_id: UUID, f: AuditFilter) -> tuple[str, dict[str, Any]]:
        clauses = ["a.tenant_id = :tenant_id"]
        params: dict[str, Any] = {"tenant_id": str(tenant_id)}
        if f.action_type:
            clauses.append("a.action_type = :action_type")
            params["action_type"] = f.action_type
        if f.action_prefix:
            clauses.append("a.action_type LIKE :action_prefix")
            params["action_prefix"] = f.action_prefix.replace("%", "").replace("_", r"\_") + "%"
        if f.entity_type:
            clauses.append("a.entity_type = :entity_type")
            params["entity_type"] = f.entity_type
        if f.entity_id:
            clauses.append("a.entity_id = :entity_id")
            params["entity_id"] = str(f.entity_id)
        if f.actor_user_id:
            clauses.append("a.actor_user_id = :actor_user_id")
            params["actor_user_id"] = str(f.actor_user_id)
        if f.created_from:
            clauses.append("a.created_at >= :created_from")
            params["created_from"] = f.created_from
        if f.created_to:
            clauses.append("a.created_at < :created_to")
            params["created_to"] = f.created_to
        return " AND ".join(clauses), params

    def page(
        self, tenant_id: UUID, f: AuditFilter, *, page: int, page_size: int
    ) -> tuple[list[dict[str, Any]], int]:
        size = max(1, min(page_size, MAX_PAGE_SIZE))
        offset = max(0, page - 1) * size
        where, params = self._where(tenant_id, f)
        total = int(
            self._conn.execute(
                text(f"SELECT count(*) FROM platform.audit_log a WHERE {where}"),  # noqa: S608
                params,
            ).scalar_one()
        )
        rows = (
            self._conn.execute(
                text(
                    f"""
                    SELECT a.id, a.seq, a.created_at, a.action_type, a.entity_type,
                           a.entity_id, a.actor_user_id, a.payload_json,
                           u.email AS actor_email, u.display_name AS actor_display_name
                    FROM platform.audit_log a
                    LEFT JOIN access.users u ON u.id = a.actor_user_id
                    WHERE {where}
                    ORDER BY a.created_at DESC, a.seq DESC
                    LIMIT :limit OFFSET :offset
                    """  # noqa: S608
                ),
                {**params, "limit": size, "offset": offset},
            )
            .mappings()
            .all()
        )
        return [dict(r) for r in rows], total

    def action_types(self, tenant_id: UUID) -> list[str]:
        rows = self._conn.execute(
            text(
                """
                SELECT DISTINCT action_type FROM platform.audit_log
                WHERE tenant_id = :tenant_id ORDER BY action_type
                """
            ),
            {"tenant_id": str(tenant_id)},
        ).all()
        return [str(r[0]) for r in rows]
