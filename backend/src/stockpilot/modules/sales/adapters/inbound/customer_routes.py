"""Customer HTTP API."""

from __future__ import annotations

import re
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field, field_validator

from stockpilot.modules.access.public import ActorContext, require_actor, require_csrf
from stockpilot.modules.sales.adapters.outbound.customer_repo import CustomerRepository
from stockpilot.platform.http.idempotent import IdempotencyGate, invalid_key, missing_key_problem
from stockpilot.platform.http.problems import problem
from stockpilot.platform.persistence.uow import UnitOfWork

router = APIRouter(tags=["customers"])

_HTML_TAG = re.compile(r"[<>]")
_POSTAL = re.compile(r"^[0-9\-]*$")


def _strip_optional(v: object) -> object:
    if isinstance(v, str):
        cleaned = v.strip()
        return cleaned if cleaned else None
    return v


def _reject_html(v: object) -> object:
    if isinstance(v, str) and _HTML_TAG.search(v):
        raise ValueError("must be plain text without HTML")
    return v


class CustomerOut(BaseModel):
    id: str
    tenant_id: str
    name: str
    phone: str | None = None
    email: str | None = None
    notes: str | None = None
    address_line: str | None = None
    city: str | None = None
    postal_code: str | None = None
    version: int


class CreateCustomerBody(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    address_line: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v

    @field_validator("address_line", "city", "notes", "phone", "email", mode="before")
    @classmethod
    def clean_optional(cls, v: object) -> object:
        return _reject_html(_strip_optional(v))

    @field_validator("postal_code", mode="before")
    @classmethod
    def clean_postal(cls, v: object) -> object:
        cleaned = _strip_optional(v)
        if cleaned is None:
            return None
        if not isinstance(cleaned, str) or not _POSTAL.match(cleaned):
            raise ValueError("postal_code may only contain digits and hyphens")
        return cleaned


class PatchCustomerBody(BaseModel):
    expected_version: int
    name: str | None = Field(default=None, min_length=1, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    address_line: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v

    @field_validator("address_line", "city", "notes", "phone", "email", mode="before")
    @classmethod
    def clean_optional(cls, v: object) -> object:
        return _reject_html(_strip_optional(v))

    @field_validator("postal_code", mode="before")
    @classmethod
    def clean_postal(cls, v: object) -> object:
        cleaned = _strip_optional(v)
        if cleaned is None:
            return None
        if not isinstance(cleaned, str) or not _POSTAL.match(cleaned):
            raise ValueError("postal_code may only contain digits and hyphens")
        return cleaned


def _to_out(row: dict[str, Any]) -> CustomerOut:
    return CustomerOut(
        id=str(row["id"]),
        tenant_id=str(row["tenant_id"]),
        name=str(row["name"]),
        phone=row.get("phone"),
        email=row.get("email"),
        notes=row.get("notes"),
        address_line=row.get("address_line"),
        city=row.get("city"),
        postal_code=row.get("postal_code"),
        version=int(row["version"]),
    )


@router.get("/api/v1/tenants/{tenant_id}/customers")
def list_customers(
    tenant_id: UUID,
    actor: Annotated[ActorContext, Depends(require_actor)],
) -> list[CustomerOut]:
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        rows = CustomerRepository(uow.connection).list_customers(tenant_id)
    return [_to_out(r) for r in rows]


@router.post("/api/v1/tenants/{tenant_id}/customers", status_code=201)
def create_customer(
    tenant_id: UUID,
    body: CreateCustomerBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> CustomerOut | Any:
    if not actor.can_manage_customers():
        return problem(status=403, code="FORBIDDEN", title="Forbidden")
    if invalid_key(idempotency_key):
        return missing_key_problem()
    assert idempotency_key is not None
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        gate = IdempotencyGate(
            uow.connection,
            tenant_id=tenant_id,
            user_id=actor.user_id,
            operation="customer.create",
            key=idempotency_key,
            method="POST",
            path=f"/api/v1/tenants/{tenant_id}/customers",
            body=body.model_dump(mode="json"),
        )
        early = gate.begin()
        if early is not None:
            return early
        repo = CustomerRepository(uow.connection)
        row = repo.create_customer(
            tenant_id=tenant_id,
            name=body.name,
            phone=body.phone,
            email=body.email,
            notes=body.notes,
            address_line=body.address_line,
            city=body.city,
            postal_code=body.postal_code,
        )
        repo.write_audit(
            tenant_id=tenant_id,
            actor_user_id=actor.user_id,
            action_type="customer.created",
            entity_id=UUID(str(row["id"])),
            payload={"name": body.name},
        )
        return gate.respond(status=201, body=_to_out(row).model_dump(mode="json"))


@router.patch("/api/v1/tenants/{tenant_id}/customers/{customer_id}")
def patch_customer(
    tenant_id: UUID,
    customer_id: UUID,
    body: PatchCustomerBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> CustomerOut | Any:
    if not actor.can_manage_customers():
        return problem(status=403, code="FORBIDDEN", title="Forbidden")
    if invalid_key(idempotency_key):
        return missing_key_problem()
    assert idempotency_key is not None
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        gate = IdempotencyGate(
            uow.connection,
            tenant_id=tenant_id,
            user_id=actor.user_id,
            operation="customer.patch",
            key=idempotency_key,
            method="PATCH",
            path=f"/api/v1/tenants/{tenant_id}/customers/{customer_id}",
            body=body.model_dump(mode="json", exclude_unset=True),
        )
        early = gate.begin()
        if early is not None:
            return early
        repo = CustomerRepository(uow.connection)
        result = repo.update_customer(
            tenant_id=tenant_id,
            customer_id=customer_id,
            expected_version=body.expected_version,
            name=body.name,
            phone=body.phone,
            email=body.email,
            notes=body.notes,
            address_line=body.address_line,
            city=body.city,
            postal_code=body.postal_code,
            set_address_line="address_line" in body.model_fields_set,
            set_city="city" in body.model_fields_set,
            set_postal_code="postal_code" in body.model_fields_set,
        )
        if result is None:
            return problem(status=404, code="NOT_FOUND", title="Not found")
        if result.get("__conflict__"):
            return problem(status=409, code="VERSION_CONFLICT", title="Version conflict")
        repo.write_audit(
            tenant_id=tenant_id,
            actor_user_id=actor.user_id,
            action_type="customer.updated",
            entity_id=customer_id,
            payload={"expected_version": body.expected_version},
        )
        return gate.respond(status=200, body=_to_out(result).model_dump(mode="json"))
