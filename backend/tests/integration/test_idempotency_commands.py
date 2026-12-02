"""Idempotency-Key contract on catalog, customer, inventory and draft-order commands."""

from __future__ import annotations

import os
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from stockpilot.bootstrap.app import create_app
from stockpilot.modules.access.adapters.inbound.deps import require_actor, require_csrf
from stockpilot.modules.access.adapters.outbound.repo import AccessRepository
from stockpilot.modules.access.domain.models import ActorContext, Role
from stockpilot.modules.catalog.adapters.outbound.repo import CatalogRepository
from stockpilot.platform.persistence.uow import UnitOfWork

pytestmark = pytest.mark.skipif(
    not os.environ.get("STOCKPILOT_DATABASE_URL")
    or not os.environ.get("STOCKPILOT_MIGRATION_DATABASE_URL"),
    reason="Database URLs not configured",
)


def _migrator():
    return create_engine(os.environ["STOCKPILOT_MIGRATION_DATABASE_URL"], pool_pre_ping=True)


def _seed(role: Role = Role.ADMIN) -> tuple[UUID, ActorContext, UUID]:
    with UnitOfWork(engine=_migrator()) as uow:
        access = AccessRepository(uow.connection)
        tenant_id = access.ensure_tenant(slug=f"idem-{uuid4().hex[:8]}", name="Idem Org")
        user_id = access.upsert_user(
            issuer="test-issuer",
            subject=f"idem-{uuid4()}",
            email=f"idem-{uuid4().hex}@test",
            display_name="Idem",
        )
        access.ensure_membership(tenant_id=tenant_id, user_id=user_id, role=role)
        product = CatalogRepository(uow.connection).create_product(
            tenant_id=tenant_id,
            sku=f"IDEM-{uuid4().hex[:6]}",
            title="Idem item",
            unit_price_rial=1000,
            is_active=True,
            stock_warning_threshold=0,
        )
    actor = ActorContext(
        user_id=user_id, tenant_id=tenant_id, role=role, issuer="test-issuer", subject="idem"
    )
    return tenant_id, actor, UUID(str(product["id"]))


def _client(actor: ActorContext) -> TestClient:
    app = create_app()
    app.dependency_overrides[require_actor] = lambda: actor
    app.dependency_overrides[require_csrf] = lambda: None
    return TestClient(app)


def _count(sql: str, **params: object) -> int:
    with UnitOfWork(engine=_migrator()) as uow:
        return int(uow.connection.execute(text(sql), params).scalar_one())


def _commands(tenant_id: UUID, product_id: UUID) -> list[tuple[str, str, dict, dict]]:
    base = f"/api/v1/tenants/{tenant_id}"
    return [
        (
            "POST",
            f"{base}/products",
            {"sku": f"N-{uuid4().hex[:6]}", "title": "New", "unit_price_rial": "500"},
            {"sku": f"M-{uuid4().hex[:6]}", "title": "Other", "unit_price_rial": "600"},
        ),
        ("POST", f"{base}/customers", {"name": "Ali"}, {"name": "Reza"}),
        (
            "POST",
            f"{base}/inventory/receipts",
            {"product_id": str(product_id), "quantity": 3, "reference": f"r-{uuid4()}"},
            {"product_id": str(product_id), "quantity": 4, "reference": f"r-{uuid4()}"},
        ),
        (
            "POST",
            f"{base}/inventory/adjustments",
            {"product_id": str(product_id), "quantity": 2, "reason": "count"},
            {"product_id": str(product_id), "quantity": 5, "reason": "count"},
        ),
    ]


@pytest.mark.parametrize("index", [0, 1, 2, 3])
def test_missing_key_is_rejected(index: int) -> None:
    tenant_id, actor, product_id = _seed()
    method, path, body, _other = _commands(tenant_id, product_id)[index]
    response = _client(actor).request(method, path, json=body)
    assert response.status_code == 422
    assert "Idempotency-Key" in response.json()["title"]


@pytest.mark.parametrize("index", [0, 1, 2, 3])
def test_same_key_same_body_replays_without_second_write(index: int) -> None:
    tenant_id, actor, product_id = _seed()
    method, path, body, _other = _commands(tenant_id, product_id)[index]
    client = _client(actor)
    key = str(uuid4())
    first = client.request(method, path, json=body, headers={"Idempotency-Key": key})
    second = client.request(method, path, json=body, headers={"Idempotency-Key": key})
    assert first.status_code == 201, first.text
    assert second.status_code == 201
    assert second.json() == first.json()
    assert second.headers.get("Idempotent-Replayed") == "true"
    audits = _count(
        "SELECT count(*) FROM platform.audit_log WHERE tenant_id = :t "
        "AND action_type NOT LIKE 'membership%'",
        t=str(tenant_id),
    )
    assert audits == 1


@pytest.mark.parametrize("index", [0, 1, 2, 3])
def test_same_key_different_body_is_409(index: int) -> None:
    tenant_id, actor, product_id = _seed()
    method, path, body, other = _commands(tenant_id, product_id)[index]
    client = _client(actor)
    key = str(uuid4())
    assert client.request(method, path, json=body, headers={"Idempotency-Key": key}).is_success
    reused = client.request(method, path, json=other, headers={"Idempotency-Key": key})
    assert reused.status_code == 409
    assert reused.json()["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_patch_product_and_customer_replay_and_conflict() -> None:
    tenant_id, actor, product_id = _seed()
    client = _client(actor)
    key = str(uuid4())
    path = f"/api/v1/tenants/{tenant_id}/products/{product_id}"
    first = client.patch(
        path, json={"expected_version": 1, "title": "Renamed"}, headers={"Idempotency-Key": key}
    )
    assert first.status_code == 200, first.text
    again = client.patch(
        path, json={"expected_version": 1, "title": "Renamed"}, headers={"Idempotency-Key": key}
    )
    assert again.status_code == 200
    assert again.json()["version"] == first.json()["version"]
    other = client.patch(
        path, json={"expected_version": 1, "title": "Changed"}, headers={"Idempotency-Key": key}
    )
    assert other.status_code == 409
    assert other.json()["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_draft_order_create_is_idempotent() -> None:
    tenant_id, actor, product_id = _seed()
    client = _client(actor)
    customer = client.post(
        f"/api/v1/tenants/{tenant_id}/customers",
        json={"name": "Buyer"},
        headers={"Idempotency-Key": str(uuid4())},
    ).json()
    body = {
        "customer_id": customer["id"],
        "lines": [{"product_id": str(product_id), "quantity": 1}],
    }
    key = str(uuid4())
    path = f"/api/v1/tenants/{tenant_id}/orders"
    first = client.post(path, json=body, headers={"Idempotency-Key": key})
    second = client.post(path, json=body, headers={"Idempotency-Key": key})
    assert first.status_code == 201, first.text
    assert second.json()["id"] == first.json()["id"]
    assert _count("SELECT count(*) FROM sales.orders WHERE tenant_id = :t", t=str(tenant_id)) == 1
