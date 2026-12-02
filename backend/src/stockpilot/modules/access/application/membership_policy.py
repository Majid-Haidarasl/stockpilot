"""Membership change rules (application layer, no I/O).

Rules from spec §3 / §6:
* an admin may not change their own role;
* the last active admin of an organization may not be demoted or deactivated.
"""

from __future__ import annotations

from collections.abc import Callable

from stockpilot.modules.access.domain.models import Role


class MembershipRuleViolation(Exception):
    code: str = "MEMBERSHIP_RULE"


class SelfRoleChange(MembershipRuleViolation):
    code = "SELF_ROLE_CHANGE"


class LastAdmin(MembershipRuleViolation):
    code = "LAST_ADMIN"


def would_remove_admin(*, target_role: str, new_role: Role | None, new_active: bool | None) -> bool:
    if target_role != Role.ADMIN.value:
        return False
    demoting = new_role is not None and new_role != Role.ADMIN
    deactivating = new_active is False
    return demoting or deactivating


def check_last_admin(
    *,
    target_role: str,
    new_role: Role | None,
    new_active: bool | None,
    count_admins: Callable[[], int],
) -> None:
    """Raise LastAdmin when the change would leave the tenant without an active admin."""
    if would_remove_admin(target_role=target_role, new_role=new_role, new_active=new_active):
        if count_admins() <= 1:
            raise LastAdmin()


def check_role_change(
    *,
    actor_user_id: str,
    target_user_id: str,
    target_role: str,
    new_role: Role | None,
) -> bool:
    """Return True when a role change is requested; raise SelfRoleChange for self edits."""
    if new_role is None or new_role.value == target_role:
        return False
    if str(actor_user_id) == str(target_user_id):
        raise SelfRoleChange()
    return True
