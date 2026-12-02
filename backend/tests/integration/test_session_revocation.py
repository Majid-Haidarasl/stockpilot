"""Spec §15.1: server sessions are revoked after sensitive member events."""

from __future__ import annotations

import os
from datetime import timedelta
from unittest.mock import MagicMock
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from stockpilot.bootstrap.app import create_app
from stockpilot.modules.access.adapters.inbound.deps import require_actor, require_csrf
from stockpilot.modules.access.adapters.inbound.member_routes import get_keycloak_user_admin
from stockpilot.modules.access.adapters.outbound.repo import AccessRepository, utcnow
from stockpilot.modules.access.domain.models import ActorContext, Role
from stockpilot.platform.persistence.uow import UnitOfWork
from stockpilot.platform.security.crypto import hash_token, new_token

pytestmark = pytest.mark.skipif(
    not os.environ.get("STOCKPILOT_DATABASE_URL")
    or not os.environ.get("STOCKPILOT_MIGRATION_DATABASE_URL"),
    reason="Database URLs not configured",
)


def _migrator():
    return create_engine(os.environ["STOCKPILOT_MIGRATION_DATABASE_URL"], pool_pre_ping=True)


def _seed() -> tuple[UUID, ActorContext, UUID, UUID]:
    with UnitOfWork(engine=_migrator()) as uow:
        repo = AccessRepository(uow.connection)
        tenant_id = repo.ensure_tenant(slug=f"rev-{uuid4().hex[:8]}", name="Rev Org")
        admin_id = repo.upsert_user(
            issuer="test-issuer", subject=f"rev-a-{uuid4()}", email=None, display_name="A"
        )
        member_user = repo.upsert_user(
            issuer="test-issuer", subject=f"rev-m-{uuid4()}", email=None, display_name="M"
        )
        repo.ensure_membership(tenant_id=tenant_id, user_id=admin_id, role=Role.ADMIN)
        repo.ensure_membership(tenant_id=tenant_id, user_id=member_user, role=Role.SALES)
        membership = repo.get_membership(member_user, tenant_id)
        assert membership is not None
        membership_id = UUID(str(membership["id"]))
    actor = ActorContext(
        user_id=admin_id, tenant_id=tenant_id, role=Role.ADMIN, issuer="test-issuer", subject="a"
    )
    return tenant_id, actor, member_user, membership_id


def _open_session(user_id: UUID) -> UUID:
    now = utcnow()
    with UnitOfWork(engine=_migrator()) as uow:
        sid = AccessRepository(uow.connection).create_session(
            user_id=user_id,
            session_token_hash=hash_token(new_token(32)),
            csrf_token_hash=hash_token(new_token(32)),
            encrypted_refresh_token=None,
            encrypted_id_token=None,
            expires_at=now + timedelta(hours=8),
            idle_expires_at=now + timedelta(minutes=30),
        )
        uow.commit()
    return sid


def _revoked(session_id: UUID) -> bool:
    with UnitOfWork(engine=_migrator()) as uow:
        value = uow.connection.execute(
            text("SELECT revoked_at FROM access.sessions WHERE id = :id"),
            {"id": str(session_id)},
        ).scalar_one()
    return value is not None


def _client(actor: ActorContext) -> TestClient:
    app = create_app()
    app.dependency_overrides[require_actor] = lambda: actor
    app.dependency_overrides[require_csrf] = lambda: None
    kc = MagicMock()
    kc.set_temporary_password.return_value = None
    app.dependency_overrides[get_keycloak_user_admin] = lambda: kc
    return TestClient(app)


def test_password_reset_revokes_target_sessions_only() -> None:
    tenant_id, actor, member_user, membership_id = _seed()
    target_sid = _open_session(member_user)
    admin_sid = _open_session(actor.user_id)
    r = _client(actor).post(
        f"/api/v1/tenants/{tenant_id}/members/{membership_id}/reset-password",
        json={"new_password": "Passw0rd!x"},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert r.status_code == 200, r.text
    assert _revoked(target_sid)
    assert not _revoked(admin_sid)


def test_role_change_revokes_target_sessions() -> None:
    tenant_id, actor, member_user, membership_id = _seed()
    sid = _open_session(member_user)
    r = _client(actor).patch(
        f"/api/v1/tenants/{tenant_id}/members/{membership_id}",
        json={"role": "viewer"},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert r.status_code == 200, r.text
    assert _revoked(sid)


def test_deactivation_revokes_target_sessions() -> None:
    tenant_id, actor, member_user, membership_id = _seed()
    sid = _open_session(member_user)
    r = _client(actor).patch(
        f"/api/v1/tenants/{tenant_id}/members/{membership_id}",
        json={"is_active": False},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert r.status_code == 200, r.text
    assert _revoked(sid)


def test_revoke_session_by_token_hash() -> None:
    _tenant, _actor, member_user, _m = _seed()
    raw = new_token(32)
    now = utcnow()
    with UnitOfWork(engine=_migrator()) as uow:
        sid = AccessRepository(uow.connection).create_session(
            user_id=member_user,
            session_token_hash=hash_token(raw),
            csrf_token_hash=hash_token(new_token(32)),
            encrypted_refresh_token=None,
            encrypted_id_token=None,
            expires_at=now + timedelta(hours=1),
            idle_expires_at=now + timedelta(minutes=30),
        )
        uow.commit()
    with UnitOfWork(engine=_migrator()) as uow:
        AccessRepository(uow.connection).revoke_session_by_token_hash(hash_token(raw))
        uow.commit()
    assert _revoked(sid)
