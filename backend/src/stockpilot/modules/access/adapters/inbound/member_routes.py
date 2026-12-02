"""Organization member management."""

from __future__ import annotations

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field, field_validator, model_validator

from stockpilot.modules.access.adapters.inbound.deps import require_actor, require_csrf
from stockpilot.modules.access.adapters.outbound.keycloak_admin import (
    KeycloakUserAdmin,
    KeycloakUserAdminError,
    get_keycloak_user_admin,
)
from stockpilot.modules.access.adapters.outbound.repo import AccessRepository
from stockpilot.modules.access.application.membership_policy import (
    LastAdmin,
    SelfRoleChange,
    check_last_admin,
    check_role_change,
)
from stockpilot.modules.access.domain.models import ActorContext, Role
from stockpilot.platform.http.problems import problem
from stockpilot.platform.persistence.idempotency import (
    IdempotencyInProgress,
    IdempotencyKeyReused,
    IdempotencyStore,
    StoredResponse,
    fingerprint,
)
from stockpilot.platform.persistence.uow import UnitOfWork
from stockpilot.platform.settings import Settings, get_settings

router = APIRouter(tags=["members"])

CONTRACT_VERSION = "v1"


class CreateMemberBody(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    display_name: str = Field(min_length=1, max_length=200)
    role: Literal["admin", "sales", "warehouse", "viewer"]
    initial_password: str = Field(min_length=8, max_length=200)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        email = value.strip().lower()
        if "@" not in email or email.startswith("@") or email.endswith("@"):
            msg = "Invalid email"
            raise ValueError(msg)
        local, _, domain = email.partition("@")
        if not local or "." not in domain:
            msg = "Invalid email"
            raise ValueError(msg)
        return email


class PatchMemberBody(BaseModel):
    role: Literal["admin", "sales", "warehouse", "viewer"] | None = None
    is_active: bool | None = None
    expected_version: int | None = Field(default=None)

    @model_validator(mode="after")
    def require_one_field(self) -> PatchMemberBody:
        if self.role is None and self.is_active is None:
            msg = "At least one of role or is_active is required"
            raise ValueError(msg)
        return self


class ResetMemberPasswordBody(BaseModel):
    new_password: str = Field(min_length=8, max_length=200)


def _member_out(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "user_id": str(row["user_id"]),
        "tenant_id": str(row["tenant_id"]),
        "role": row["role"],
        "is_active": bool(row.get("is_active", True)),
        "email": row.get("email"),
        "display_name": row.get("display_name"),
    }


def _list_row_out(r: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(r["id"]),
        "user_id": str(r["user_id"]),
        "role": r["role"],
        "is_active": bool(r.get("is_active", True)),
        "email": r.get("email"),
        "display_name": r.get("display_name"),
    }


def _last_admin_problem() -> Any:
    return problem(
        status=409,
        code="LAST_ADMIN",
        title="نمی‌توان آخرین مدیر را تغییر داد",
        detail="آخرین مدیر فعال سازمان را نمی‌توان تنزل داد یا غیرفعال کرد.",
    )


def _guard_last_admin(
    repo: AccessRepository,
    tenant_id: UUID,
    target: dict[str, Any],
    *,
    new_role: Role | None,
    new_active: bool | None,
) -> Any | None:
    try:
        check_last_admin(
            target_role=str(target["role"]),
            new_role=new_role,
            new_active=new_active,
            count_admins=lambda: repo.count_admins(tenant_id),
        )
    except LastAdmin:
        return _last_admin_problem()
    return None


@router.get("/api/v1/tenants/{tenant_id}/members")
def list_members(
    tenant_id: UUID,
    actor: Annotated[ActorContext, Depends(require_actor)],
) -> list[dict[str, Any]] | Any:
    if actor.role != Role.ADMIN:
        return problem(
            status=403,
            code="FORBIDDEN",
            title="دسترسی مجاز نیست",
            detail="فقط مدیر سازمان می‌تواند اعضا را ببیند.",
        )
    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        rows = AccessRepository(uow.connection).list_members(tenant_id)
    return [_list_row_out(r) for r in rows]


@router.post("/api/v1/tenants/{tenant_id}/members", status_code=201)
def create_member(
    tenant_id: UUID,
    body: CreateMemberBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    kc: Annotated[KeycloakUserAdmin, Depends(get_keycloak_user_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> dict[str, Any] | Any:
    if not actor.can_manage_members():
        return problem(
            status=403,
            code="FORBIDDEN",
            title="دسترسی مجاز نیست",
            detail="فقط مدیر سازمان می‌تواند عضو اضافه کند.",
        )
    if not idempotency_key:
        return problem(
            status=422,
            code="VALIDATION_ERROR",
            title="هدر Idempotency-Key الزامی است",
        )

    path = f"/api/v1/tenants/{tenant_id}/members"
    fp = fingerprint(
        method="POST",
        path=path,
        contract_version=CONTRACT_VERSION,
        body={
            "email": body.email.lower(),
            "display_name": body.display_name,
            "role": body.role,
        },
    )
    new_role = Role(body.role)
    email = str(body.email).lower()

    try:
        subject, created_new = kc.create_or_get_user(
            email=email,
            display_name=body.display_name,
        )
        if created_new:
            kc.set_temporary_password(subject=subject, password=body.initial_password)
    except KeycloakUserAdminError:
        return problem(
            status=502,
            code="KEYCLOAK_ERROR",
            title="خطا در سامانه هویت",
            detail="ایجاد کاربر در Keycloak انجام نشد.",
        )

    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        store = IdempotencyStore(uow.connection)
        try:
            prior = store.begin(
                tenant_id=tenant_id,
                user_id=actor.user_id,
                operation="membership.create",
                key=idempotency_key,
                fp=fp,
            )
        except IdempotencyKeyReused:
            return problem(
                status=409,
                code="IDEMPOTENCY_KEY_REUSED",
                title="Idempotency-Key با بدنهٔ دیگری استفاده شده",
            )
        except IdempotencyInProgress as exc:
            resp = problem(
                status=409,
                code="IDEMPOTENCY_IN_PROGRESS",
                title="درخواست با این Idempotency-Key هنوز در جریان است",
            )
            resp.headers["Retry-After"] = str(exc.retry_after)
            return resp
        if prior is not None:
            if prior.status >= 400:
                return problem(
                    status=prior.status,
                    code=str(prior.body.get("code", "REPLAY")),
                    title=str(prior.body.get("title", "Replayed response")),
                )
            return prior.body

        repo = AccessRepository(uow.connection)
        repo.lock_tenant(tenant_id)
        user_id = repo.upsert_user(
            issuer=settings.oidc_issuer,
            subject=subject,
            email=email,
            display_name=body.display_name,
        )
        existing = repo.get_membership_any(user_id, tenant_id)
        if existing is not None:
            if existing.get("is_active"):
                store.complete(
                    tenant_id=tenant_id,
                    user_id=actor.user_id,
                    operation="membership.create",
                    key=idempotency_key,
                    response=StoredResponse(
                        status=409,
                        body={
                            "code": "MEMBER_EXISTS",
                            "title": "عضو از قبل وجود دارد",
                        },
                        headers={},
                    ),
                )
                uow.commit()
                return problem(
                    status=409,
                    code="MEMBER_EXISTS",
                    title="عضو از قبل وجود دارد",
                )
            row = repo.reactivate_membership(UUID(str(existing["id"])), tenant_id, new_role)
            if row is None:
                return problem(status=404, code="NOT_FOUND", title="یافت نشد")
        else:
            row = repo.create_membership(
                tenant_id=tenant_id,
                user_id=user_id,
                role=new_role,
                is_active=True,
            )
        repo.write_audit(
            tenant_id=tenant_id,
            actor_user_id=actor.user_id,
            action_type="membership.created",
            entity_type="membership",
            entity_id=UUID(str(row["id"])),
            payload={"role": new_role.value, "email": email},
        )
        out = _member_out({**row, "email": email, "display_name": body.display_name})
        store.complete(
            tenant_id=tenant_id,
            user_id=actor.user_id,
            operation="membership.create",
            key=idempotency_key,
            response=StoredResponse(status=201, body=out, headers={}),
        )
        uow.commit()
    return out


@router.patch("/api/v1/tenants/{tenant_id}/members/{member_id}")
def patch_member(
    tenant_id: UUID,
    member_id: UUID,
    body: PatchMemberBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> dict[str, Any] | Any:
    if not actor.can_manage_members():
        return problem(
            status=403,
            code="FORBIDDEN",
            title="دسترسی مجاز نیست",
            detail="فقط مدیر سازمان می‌تواند عضو را ویرایش کند.",
        )
    if not idempotency_key:
        return problem(
            status=422,
            code="VALIDATION_ERROR",
            title="هدر Idempotency-Key الزامی است",
        )

    path = f"/api/v1/tenants/{tenant_id}/members/{member_id}"
    fp = fingerprint(
        method="PATCH",
        path=path,
        contract_version=CONTRACT_VERSION,
        body=body.model_dump(mode="json", exclude_none=True),
    )
    new_role = Role(body.role) if body.role is not None else None

    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        store = IdempotencyStore(uow.connection)
        try:
            prior = store.begin(
                tenant_id=tenant_id,
                user_id=actor.user_id,
                operation="membership.patch",
                key=idempotency_key,
                fp=fp,
            )
        except IdempotencyKeyReused:
            return problem(
                status=409,
                code="IDEMPOTENCY_KEY_REUSED",
                title="Idempotency-Key با بدنهٔ دیگری استفاده شده",
            )
        except IdempotencyInProgress as exc:
            resp = problem(
                status=409,
                code="IDEMPOTENCY_IN_PROGRESS",
                title="درخواست با این Idempotency-Key هنوز در جریان است",
            )
            resp.headers["Retry-After"] = str(exc.retry_after)
            return resp
        if prior is not None:
            if prior.status >= 400:
                return problem(
                    status=prior.status,
                    code=str(prior.body.get("code", "REPLAY")),
                    title=str(prior.body.get("title", "Replayed response")),
                )
            return prior.body

        repo = AccessRepository(uow.connection)
        repo.lock_tenant(tenant_id)
        target = repo.get_member_in_tenant(member_id, tenant_id)
        if target is None:
            return problem(status=404, code="NOT_FOUND", title="یافت نشد")

        try:
            role_changes = check_role_change(
                actor_user_id=str(actor.user_id),
                target_user_id=str(target["user_id"]),
                target_role=str(target["role"]),
                new_role=new_role,
            )
            self_change = False
        except SelfRoleChange:
            role_changes = True
            self_change = True
        if role_changes:
            if self_change:
                store.complete(
                    tenant_id=tenant_id,
                    user_id=actor.user_id,
                    operation="membership.patch",
                    key=idempotency_key,
                    response=StoredResponse(
                        status=403,
                        body={
                            "code": "SELF_ROLE_CHANGE",
                            "title": "تغییر نقش خود مجاز نیست",
                        },
                        headers={},
                    ),
                )
                uow.commit()
                return problem(
                    status=403,
                    code="SELF_ROLE_CHANGE",
                    title="تغییر نقش خود مجاز نیست",
                    detail="نمی‌توانید نقش خودتان را تغییر دهید.",
                )
            guard = _guard_last_admin(
                repo, tenant_id, target, new_role=new_role, new_active=body.is_active
            )
            if guard is not None:
                return guard

        if body.is_active is False:
            guard = _guard_last_admin(repo, tenant_id, target, new_role=new_role, new_active=False)
            if guard is not None:
                return guard

        updated = dict(target)
        if new_role is not None and new_role.value != target["role"]:
            row = repo.update_member_role(member_id, tenant_id, new_role)
            if row is None:
                return problem(status=404, code="NOT_FOUND", title="یافت نشد")
            updated = row
            repo.write_audit(
                tenant_id=tenant_id,
                actor_user_id=actor.user_id,
                action_type="membership.role_changed",
                entity_type="membership",
                entity_id=member_id,
                payload={"role": new_role.value},
            )
            # Privilege change: force the member to sign in again (spec §15.1).
            repo.revoke_user_sessions(UUID(str(target["user_id"])))

        currently_active = bool(target.get("is_active", True))
        if body.is_active is not None and bool(body.is_active) != currently_active:
            row = repo.update_member_active(member_id, tenant_id, is_active=body.is_active)
            if row is None:
                return problem(status=404, code="NOT_FOUND", title="یافت نشد")
            updated = row
            if not body.is_active:
                repo.write_audit(
                    tenant_id=tenant_id,
                    actor_user_id=actor.user_id,
                    action_type="membership.deactivated",
                    entity_type="membership",
                    entity_id=member_id,
                    payload={},
                )
                repo.revoke_user_sessions(UUID(str(target["user_id"])))

        out = _member_out(
            {
                **updated,
                "email": target.get("email"),
                "display_name": target.get("display_name"),
            }
        )
        store.complete(
            tenant_id=tenant_id,
            user_id=actor.user_id,
            operation="membership.patch",
            key=idempotency_key,
            response=StoredResponse(status=200, body=out, headers={}),
        )
        uow.commit()
    return out


@router.post("/api/v1/tenants/{tenant_id}/members/{member_id}/reset-password")
def reset_member_password(
    tenant_id: UUID,
    member_id: UUID,
    body: ResetMemberPasswordBody,
    actor: Annotated[ActorContext, Depends(require_actor)],
    _: Annotated[Any, Depends(require_csrf)],
    kc: Annotated[KeycloakUserAdmin, Depends(get_keycloak_user_admin)],
    settings: Annotated[Settings, Depends(get_settings)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> dict[str, Any] | Any:
    if not actor.can_manage_members():
        return problem(
            status=403,
            code="FORBIDDEN",
            title="دسترسی مجاز نیست",
            detail="فقط مدیر سازمان می‌تواند رمز را بازنشانی کند.",
        )
    if not idempotency_key:
        return problem(
            status=422,
            code="VALIDATION_ERROR",
            title="هدر Idempotency-Key الزامی است",
        )

    path = f"/api/v1/tenants/{tenant_id}/members/{member_id}/reset-password"
    fp = fingerprint(
        method="POST",
        path=path,
        contract_version=CONTRACT_VERSION,
        body={"member_id": str(member_id)},
    )

    with UnitOfWork(user_id=actor.user_id, tenant_id=actor.tenant_id, role=actor.role.value) as uow:
        store = IdempotencyStore(uow.connection)
        try:
            prior = store.begin(
                tenant_id=tenant_id,
                user_id=actor.user_id,
                operation="membership.password_reset",
                key=idempotency_key,
                fp=fp,
            )
        except IdempotencyKeyReused:
            return problem(
                status=409,
                code="IDEMPOTENCY_KEY_REUSED",
                title="Idempotency-Key با بدنهٔ دیگری استفاده شده",
            )
        except IdempotencyInProgress as exc:
            resp = problem(
                status=409,
                code="IDEMPOTENCY_IN_PROGRESS",
                title="درخواست با این Idempotency-Key هنوز در جریان است",
            )
            resp.headers["Retry-After"] = str(exc.retry_after)
            return resp
        if prior is not None:
            if prior.status >= 400:
                return problem(
                    status=prior.status,
                    code=str(prior.body.get("code", "REPLAY")),
                    title=str(prior.body.get("title", "Replayed response")),
                )
            return prior.body

        repo = AccessRepository(uow.connection)
        target = repo.get_member_in_tenant(member_id, tenant_id)
        if target is None:
            return problem(status=404, code="NOT_FOUND", title="یافت نشد")

        user = repo.get_user(UUID(str(target["user_id"])))
        if user is None or not user.get("subject"):
            return problem(status=404, code="NOT_FOUND", title="یافت نشد")

        try:
            kc.set_temporary_password(subject=str(user["subject"]), password=body.new_password)
        except KeycloakUserAdminError:
            return problem(
                status=502,
                code="KEYCLOAK_ERROR",
                title="خطا در سامانه هویت",
                detail="بازنشانی رمز در Keycloak انجام نشد.",
            )

        repo.write_audit(
            tenant_id=tenant_id,
            actor_user_id=actor.user_id,
            action_type="membership.password_reset",
            entity_type="membership",
            entity_id=member_id,
            payload={"user_id": str(target["user_id"])},
        )
        # Credentials changed: every existing session of that user is revoked.
        repo.revoke_user_sessions(UUID(str(target["user_id"])))
        out = {"status": "ok", "membership_id": str(member_id)}
        store.complete(
            tenant_id=tenant_id,
            user_id=actor.user_id,
            operation="membership.password_reset",
            key=idempotency_key,
            response=StoredResponse(status=200, body=out, headers={}),
        )
        uow.commit()
    return out
