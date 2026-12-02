# ADR-011 — Admin creates members with a temporary password (deviation from spec §3.3)

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Spec §3.3 says identities are linked to organizations only through an operator
tool inside the container, and that passwords are handled only by Keycloak.
For a classroom demo this meant an organization admin could not add a
colleague without shell access to the server.

## Decision

Organization admins can create a member from the **Members** page:

1. The API calls the Keycloak Admin REST API with a dedicated
   **service-account client** `stockpilot-user-admin` that has only
   `realm-management` → `manage-users`, `view-users`, `query-users`.
   Its secret is read from an untracked file
   (`.secrets/keycloak_user_admin_client_secret`) or env var, never committed.
2. Keycloak stores the password as **temporary** and adds the
   `UPDATE_PASSWORD` required action, so the user must choose a new password
   at first login. StockPilot never stores the password.
3. The temporary password is shown **once** in the UI (React local state),
   cleared when the dialog closes, never cached by TanStack Query, never
   logged, never written to audit payloads, and never echoed in API responses.
4. A membership row (`access.memberships`) links the Keycloak subject to the
   tenant with a role. `is_active=false` removes access on the very next
   request because `require_actor` checks it on every call.
5. Every create / role change / deactivate / password reset is audited
   (without secrets) and protected by `Idempotency-Key`.

The operator tool (`ops bootstrap`) remains available and is still the only
way to create the **first** admin of an organization.

## Consequences

- Passwords still never touch the StockPilot database — the spirit of §3.3
  ("Keycloak owns credentials") is preserved, but the *channel* differs.
- The service-account secret becomes a sensitive value; rotation is described
  in `docs/runbooks/secret-rotation.md`.
- Brute-force protection is enabled on the realm, so a leaked temporary
  password has a limited guessing window.
