"""Audit log API: admin only, tenant-scoped (RLS), pagination and filters."""

from __future__ import annotations

import json
import os
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from stockpilot.bootstrap.app import create_app
from stockpilot.modules.access.adapters.inbound.deps import require_actor, require_csrf
from stockpilot.modules.access.adapters.outbound.repo import AccessRepository
from stockpilot.modules.access.domain.models import ActorContext, Role
from stockpilot.platform.persistence.uow import UnitOfWork

pytestmark = pytest.mark.skipif(
    not os.environ.get("STOCKPILOT_DATABASE_URL")
    or not os.environ.get("STOCKPILOT_MIGRATION_DATABASE_URL"),
    reason="Database URLs not configured",
)


def _migrator():
    return create_engine(os.environ["STOCKPILOT_MIGRATION_DATABASE_URL"], pool_pre_ping=True)


def _seed(role: Role) -> tuple[UUID, ActorContext]:
    with UnitOfWork(engine=_migrator()) as uow:
        access = AccessRepository(uow.connection)
        tenant_id = access.ensure_tenant(slug=f"aud-{uuid4().hex[:8]}", name="Audit Org")
        user_id = access.upsert_user(
            issuer="test-issuer",
            subject=f"aud-{uuid4()}",
            email=f"aud-{uuid4().hex}@test",
            display_name="Auditor",
        )
        access.ensure_membership(tenant_id=tenant_id, user_id=user_id, role=role)
    actor = ActorContext(
        user_id=user_id, tenant_id=tenant_id, role=role, issuer="test-issuer", subject="aud"
    )
    return tenant_id, actor


def _insert(tenant_id: UUID, actor_id: UUID | None, action: str, entity: str, n: int = 1) -> None:
    with UnitOfWork(engine=_migrator()) as uow:
        for i in range(n):
            uow.connection.execute(
                text(
                    """
                    INSERT INTO platform.audit_log
                      (id, tenant_id, actor_user_id, action_type, entity_type, entity_id,
                       payload_json)
                    VALUES (:id, :t, :a, :act, :ent, :eid, CAST(:p AS jsonb))
                    """
                ),
                {
                    "id": str(uuid4()),
                    "t": str(tenant_id),
                    "a": str(actor_id) if actor_id else None,
                    "act": action,
                    "ent": entity,
                    "eid": str(uuid4()),
                    "p": json.dumps({"i": i}),
                },
            )


def _client(actor: ActorContext) -> TestClient:
    app = create_app()
    app.dependency_overrides[require_actor] = lambda: actor
    app.dependency_overrides[require_csrf] = lambda: None
    return TestClient(app)


def test_admin_sees_paginated_newest_first_with_actor() -> None:
    tenant_id, actor = _seed(Role.ADMIN)
    _insert(tenant_id, actor.user_id, "product.created", "product", n=3)
    _insert(tenant_id, actor.user_id, "order.reserved", "order", n=2)
    client = _client(actor)
    r = client.get(f"/api/v1/tenants/{tenant_id}/audit-log", params={"page_size": 2})
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 5
    assert len(body["items"]) == 2
    assert body["items"][0]["actor_display_name"] == "Auditor"
    assert set(body["action_types"]) == {"product.created", "order.reserved"}
    r3 = client.get(f"/api/v1/tenants/{tenant_id}/audit-log", params={"page_size": 2, "page": 3})
    assert len(r3.json()["items"]) == 1


def test_filters_action_entity_and_prefix() -> None:
    tenant_id, actor = _seed(Role.ADMIN)
    _insert(tenant_id, actor.user_id, "product.created", "product", n=2)
    _insert(tenant_id, None, "order.expired", "order", n=1)
    client = _client(actor)
    url = f"/api/v1/tenants/{tenant_id}/audit-log"
    assert client.get(url, params={"action_type": "order.expired"}).json()["total"] == 1
    assert client.get(url, params={"entity_type": "product"}).json()["total"] == 2
    assert client.get(url, params={"action_prefix": "order."}).json()["total"] == 1
    by_actor = client.get(url, params={"actor_user_id": str(actor.user_id)}).json()
    assert by_actor["total"] == 2
    future = client.get(url, params={"created_from": "2999-01-01T00:00:00Z"}).json()
    assert future["total"] == 0


@pytest.mark.parametrize("role", [Role.SALES, Role.WAREHOUSE, Role.VIEWER])
def test_non_admin_forbidden(role: Role) -> None:
    tenant_id, actor = _seed(role)
    r = _client(actor).get(f"/api/v1/tenants/{tenant_id}/audit-log")
    assert r.status_code == 403
    assert r.json()["code"] == "FORBIDDEN"


def test_tenant_isolation() -> None:
    tenant_a, admin_a = _seed(Role.ADMIN)
    tenant_b, admin_b = _seed(Role.ADMIN)
    _insert(tenant_b, admin_b.user_id, "customer.created", "customer", n=4)
    client = _client(admin_a)
    # Even when asking for B's path, the actor context (A) and RLS scope the read.
    for path_tenant in (tenant_a, tenant_b):
        body = client.get(f"/api/v1/tenants/{path_tenant}/audit-log").json()
        assert body["total"] == 0
        assert body["items"] == []


def test_page_size_bounds() -> None:
    tenant_id, actor = _seed(Role.ADMIN)
    client = _client(actor)
    url = f"/api/v1/tenants/{tenant_id}/audit-log"
    assert client.get(url, params={"page_size": 101}).status_code == 422
    assert client.get(url, params={"page": 0}).status_code == 422
