"""Unit tests for membership change rules."""

from __future__ import annotations

import pytest

from stockpilot.modules.access.application.membership_policy import (
    LastAdmin,
    SelfRoleChange,
    check_last_admin,
    check_role_change,
    would_remove_admin,
)
from stockpilot.modules.access.domain.models import Role


@pytest.mark.parametrize(
    ("target", "new_role", "new_active", "expected"),
    [
        ("admin", Role.SALES, None, True),
        ("admin", None, False, True),
        ("admin", Role.ADMIN, True, False),
        ("admin", None, None, False),
        ("sales", Role.VIEWER, False, False),
    ],
)
def test_would_remove_admin(
    target: str, new_role: Role | None, new_active: bool | None, expected: bool
) -> None:
    assert would_remove_admin(target_role=target, new_role=new_role, new_active=new_active) is (
        expected
    )


def test_last_admin_is_protected() -> None:
    with pytest.raises(LastAdmin):
        check_last_admin(
            target_role="admin", new_role=Role.VIEWER, new_active=None, count_admins=lambda: 1
        )


def test_second_admin_can_be_demoted() -> None:
    check_last_admin(
        target_role="admin", new_role=Role.VIEWER, new_active=None, count_admins=lambda: 2
    )


def test_admin_count_not_queried_for_non_admin_targets() -> None:
    def boom() -> int:
        raise AssertionError("should not be called")

    check_last_admin(target_role="sales", new_role=None, new_active=False, count_admins=boom)


def test_self_role_change_rejected() -> None:
    with pytest.raises(SelfRoleChange):
        check_role_change(
            actor_user_id="u1", target_user_id="u1", target_role="admin", new_role=Role.SALES
        )


def test_role_change_detection() -> None:
    assert check_role_change(
        actor_user_id="u1", target_user_id="u2", target_role="sales", new_role=Role.VIEWER
    )
    assert not check_role_change(
        actor_user_id="u1", target_user_id="u2", target_role="sales", new_role=Role.SALES
    )
    assert not check_role_change(
        actor_user_id="u1", target_user_id="u1", target_role="sales", new_role=None
    )
