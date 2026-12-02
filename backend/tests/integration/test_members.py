"""Member management HTTP API and Keycloak integration (mocked)."""

from __future__ import annotations

import os
from unittest.mock import MagicMock
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from stockpilot.bootstrap.app import create_app
from stockpilot.modules.access.adapters.inbound.deps import (
    SessionPrincipal,
    require_actor,
    require_csrf,
    require_session,
)
from stockpilot.modules.access.adapters.inbound.member_routes import get_keycloak_user_admin
from stockpilot.modules.access.adapters.outbound.keycloak_admin import KeycloakUserAdminError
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


def _runtime():
    return create_engine(os.environ["STOCKPILOT_DATABASE_URL"], pool_pre_ping=True)


def _seed(role: Role = Role.ADMIN) -> tuple[UUID, UUID, ActorContext]:
    with UnitOfWork(engine=_migrator()) as uow:
        access = AccessRepository(uow.connection)
        tenant_id = access.ensure_tenant(slug=f"mem-{uuid4().hex[:8]}", name="Mem Org")
        user_id = access.upsert_user(
            issuer="http://localhost:8180/realms/stockpilot",
            subject=f"mem-admin-{uuid4()}",
            email=f"admin-{uuid4().hex}@test",
            display_name="Admin",
        )
        access.ensure_membership(tenant_id=tenant_id, user_id=user_id, role=role)
    actor = ActorContext(
        user_id=user_id,
        tenant_id=tenant_id,
        role=role,
        issuer="http://localhost:8180/realms/stockpilot",
        subject="admin",
        email="admin@test",
    )
    return tenant_id, user_id, actor


def _live_require_actor(actor: ActorContext):
    def _dep(tenant_id: UUID) -> ActorContext:
        with UnitOfWork(user_id=actor.user_id) as uow:
            membership = AccessRepository(uow.connection).get_membership(actor.user_id, tenant_id)
            if membership is None:
                raise HTTPException(status_code=404, detail="Not found")
            return ActorContext(
                user_id=actor.user_id,
                tenant_id=tenant_id,
                role=Role(str(membership["role"])),
                issuer=actor.issuer,
                subject=actor.subject,
                email=actor.email,
                display_name=actor.display_name,
            )

    return _dep


def _client(
    actor: ActorContext,
    kc: MagicMock | None = None,
    *,
    live_actor: bool = False,
) -> TestClient:
    app = create_app()
    if live_actor:
        app.dependency_overrides[require_actor] = _live_require_actor(actor)
    else:
        app.dependency_overrides[require_actor] = lambda: actor
    app.dependency_overrides[require_csrf] = lambda: None
    if kc is not None:
        mock = kc
    else:
        mock = MagicMock()
        mock.create_or_get_user.return_value = (f"kc-{uuid4()}", True)
        mock.set_temporary_password.return_value = None
    app.dependency_overrides[get_keycloak_user_admin] = lambda: mock
    return TestClient(app)


def test_create_member_viewer_forbidden() -> None:
    tenant_id, _, actor = _seed(Role.VIEWER)
    client = _client(actor)
    response = client.post(
        f"/api/v1/tenants/{tenant_id}/members",
        json={
            "email": "new@test.com",
            "display_name": "New",
            "role": "sales",
            "initial_password": "Passw0rd!",
        },
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 403


def test_create_member_happy_path_no_password_in_response() -> None:
    tenant_id, _, actor = _seed()
    client = _client(actor)
    response = client.post(
        f"/api/v1/tenants/{tenant_id}/members",
        json={
            "email": f"invite-{uuid4().hex}@test.com",
            "display_name": "Invite",
            "role": "sales",
            "initial_password": "Passw0rd!",
        },
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 201
    body = response.json()
    assert "password" not in body
    assert "initial_password" not in body
    assert body["role"] == "sales"
    assert body["is_active"] is True


def test_create_member_keycloak_failure_no_membership() -> None:
    tenant_id, _, actor = _seed()
    kc = MagicMock()
    kc.create_or_get_user.side_effect = KeycloakUserAdminError("fail")
    client = _client(actor, kc)
    email = f"kc-fail-{uuid4().hex}@test.com"
    response = client.post(
        f"/api/v1/tenants/{tenant_id}/members",
        json={
            "email": email,
            "display_name": "X",
            "role": "viewer",
            "initial_password": "Passw0rd!",
        },
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 502
    with UnitOfWork(engine=_migrator()) as uow:
        access = AccessRepository(uow.connection)
        user = access.get_user_by_email(email)
        assert user is None or not access.get_membership_any(user["id"], tenant_id)


def test_create_member_existing_kc_user_only_membership() -> None:
    tenant_id, _, actor = _seed()
    kc = MagicMock()
    kc.create_or_get_user.return_value = ("existing-kc-subject", False)
    client = _client(actor, kc)
    email = f"exists-{uuid4().hex}@test.com"
    response = client.post(
        f"/api/v1/tenants/{tenant_id}/members",
        json={
            "email": email,
            "display_name": "Exists",
            "role": "warehouse",
            "initial_password": "Passw0rd!",
        },
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 201
    kc.set_temporary_password.assert_not_called()


def test_patch_self_role_forbidden() -> None:
    tenant_id, user_id, actor = _seed()
    with UnitOfWork(engine=_migrator()) as uow:
        members = AccessRepository(uow.connection).list_members(tenant_id)
        mine = next(m for m in members if str(m["user_id"]) == str(user_id))
    client = _client(actor)
    response = client.patch(
        f"/api/v1/tenants/{tenant_id}/members/{mine['id']}",
        json={"role": "viewer"},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 403
    assert response.json()["code"] == "SELF_ROLE_CHANGE"


def test_deactivate_last_admin_self_blocked() -> None:
    tenant_id, user_id, actor = _seed()
    with UnitOfWork(engine=_migrator()) as uow:
        members = AccessRepository(uow.connection).list_members(tenant_id)
        mine = next(m for m in members if str(m["user_id"]) == str(user_id))
    client = _client(actor)
    response = client.patch(
        f"/api/v1/tenants/{tenant_id}/members/{mine['id']}",
        json={"is_active": False},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "LAST_ADMIN"


def test_patch_cross_tenant_404() -> None:
    tenant_a, _, actor_a = _seed()
    tenant_b, _, _ = _seed()
    with UnitOfWork(engine=_migrator()) as uow:
        other_mid = AccessRepository(uow.connection).list_members(tenant_b)[0]["id"]
    client = _client(actor_a)
    response = client.patch(
        f"/api/v1/tenants/{tenant_a}/members/{other_mid}",
        json={"is_active": False},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 404


def test_deactivate_then_require_actor_404() -> None:
    tenant_id, _, admin = _seed()
    other_tenant, _, _ = _seed()
    with UnitOfWork(engine=_migrator()) as uow:
        repo = AccessRepository(uow.connection)
        target_uid = repo.upsert_user(
            issuer="test",
            subject=f"victim-{uuid4()}",
            email=f"victim-{uuid4().hex}@test",
            display_name="Victim",
        )
        mid = repo.ensure_membership(tenant_id=tenant_id, user_id=target_uid, role=Role.SALES)
        repo.ensure_membership(tenant_id=other_tenant, user_id=target_uid, role=Role.VIEWER)

    victim = ActorContext(
        user_id=target_uid,
        tenant_id=tenant_id,
        role=Role.SALES,
        issuer="test",
        subject="victim",
    )
    victim_principal = SessionPrincipal(
        session_id=uuid4(),
        user_id=target_uid,
        issuer="test",
        subject="victim",
        email="victim@test",
        display_name="Victim",
        csrf_token_hash="unused",
    )
    victim_client = _client(victim, live_actor=True)
    victim_client.app.dependency_overrides[require_session] = lambda: victim_principal
    assert victim_client.get(f"/api/v1/tenants/{tenant_id}/products").status_code == 200
    me_before = victim_client.get("/api/v1/me")
    assert me_before.status_code == 200
    org_ids_before = {o["tenant_id"] for o in me_before.json()["organizations"]}
    assert str(tenant_id) in org_ids_before

    admin_client = _client(admin)
    response = admin_client.patch(
        f"/api/v1/tenants/{tenant_id}/members/{mid}",
        json={"is_active": False},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 200
    assert response.json()["is_active"] is False

    assert victim_client.get(f"/api/v1/tenants/{tenant_id}/products").status_code == 404

    me_after = victim_client.get("/api/v1/me")
    assert me_after.status_code == 200
    org_ids_after = {o["tenant_id"] for o in me_after.json()["organizations"]}
    assert str(tenant_id) not in org_ids_after
    assert str(other_tenant) in org_ids_after

    with UnitOfWork(
        engine=_runtime(), user_id=target_uid, tenant_id=tenant_id, role="sales"
    ) as uow:
        row = AccessRepository(uow.connection).get_membership_any(target_uid, tenant_id)
        assert row is not None
        assert row["is_active"] is False
