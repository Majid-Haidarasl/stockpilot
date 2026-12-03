# HTTP API

The machine-readable contract is [`frontend/openapi.json`](../../frontend/openapi.json) (exported from the running app; CI fails if it drifts from the code, and the frontend types are checked against it). With the dev stack up, interactive docs are at http://localhost:8200/docs.

This page explains the conventions that the OpenAPI file cannot show.

## Base URL and versioning

| | |
|---|---|
| Dev API | `http://localhost:8200` |
| Business API | `/api/v1/…` (version in the path; additive changes only inside `v1`) |
| Auth endpoints | `/auth/login`, `/auth/callback` (browser redirects, not JSON) |
| Health | `/health/live` (process is up), `/health/ready` (database reachable and Alembic revision matches the code; **does not** depend on RabbitMQ) |

Every business route is tenant-scoped: `/api/v1/tenants/{tenant_id}/…`. A user who is not an active member of that tenant gets **404**; a member without the needed role gets **403** ([ADR-003](../architecture/decisions/ADR-003-tenant-isolation.md)).

## Authentication

Browsers log in through Keycloak (OIDC Authorization Code + PKCE). The API sets an opaque, `HttpOnly`, `SameSite=Lax` session cookie and a readable CSRF cookie ([ADR-004](../architecture/decisions/ADR-004-login-and-session.md)). There are no bearer tokens and no passwords in this API.

```text
GET  /auth/login          → 302 Keycloak
GET  /auth/callback       → sets session + CSRF cookies, 302 to the frontend
GET  /api/v1/me           → current user and their organizations
POST /api/v1/auth/logout  → ends the session (needs X-CSRF-Token)
```

Sessions end after 30 minutes idle or 8 hours absolute, and are revoked on logout, password reset, role change and deactivation.

## Required headers on changes

| Header | When | Notes |
|---|---|---|
| `X-CSRF-Token` | every `POST` / `PATCH` / `DELETE` | value of the CSRF cookie; the `Origin` header is also checked |
| `Idempotency-Key` | every business command | any unique string per *intended* action (the frontend sends a UUID). Missing → `422 VALIDATION_ERROR` |
| `X-Request-ID` | optional | echoed back and written to every log line; generate one when reporting a problem |

**Idempotency.** Repeating a request with the same key and the same body returns the stored response (same status, same body) without doing the work again — safe to retry after a timeout. Same key with a different body → `409 IDEMPOTENCY_KEY_REUSED`. Same key while the first request is still running → `409 IDEMPOTENCY_IN_PROGRESS`.

**Rate limit.** Changes are limited to 60 per minute per session (`STOCKPILOT_RATE_LIMIT_PER_MINUTE`). Over the limit → `429 RATE_LIMITED` with `Retry-After`. Reads are not limited.

## Errors

All errors are `application/problem+json`:

```json
{
  "type": "urn:stockpilot:problem:insufficient-stock",
  "title": "Insufficient stock",
  "status": 409,
  "code": "INSUFFICIENT_STOCK",
  "detail": "…",
  "instance": "/api/v1/orders/…/reserve",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "errors": [ { "…": "per-line or per-field detail when relevant" } ]
}
```

Clients should branch on `code`, not on `title` or `detail`. `instance` is the request path and `trace_id` matches the `X-Trace-ID` response header and the log lines, so quote it when reporting a problem. Framework-raised errors (401, 403, 404, 405, 422, 413) use the same shape, and the model (`ProblemDetails`) is part of the OpenAPI document with the 401/403/404/422 responses (plus 409/429 on writes) on every `/api/v1/` operation. <!-- PHASE-E -->

| Status | `code` | Meaning |
|---|---|---|
| 401 | `UNAUTHENTICATED` | no valid session (log in again) |
| 403 | `FORBIDDEN` | member of the tenant but the role may not do this |
| 404 | `NOT_FOUND` | missing, or belongs to another tenant |
| 409 | `VERSION_CONFLICT` | `expected_version` is stale; reload and retry |
| 409 | `INSUFFICIENT_STOCK` | reserve found a shortfall; nothing was reserved |
| 409 | `RESERVATION_EXPIRED` | confirm after `expires_at`; the order was expired and stock released |
| 409 | `LAST_ADMIN`, `SELF_ROLE_CHANGE`, `MEMBER_EXISTS` | member-management rules |
| 409 | `IMAGE_LIMIT_REACHED`, `IMAGE_DUPLICATE` | product image rules |
| 409 | `IDEMPOTENCY_KEY_REUSED`, `IDEMPOTENCY_IN_PROGRESS` | see above |
| 422 | `VALIDATION_ERROR` | bad body, query or missing header; `errors[]` lists fields |
| 413 | `PAYLOAD_TOO_LARGE` | body over `STOCKPILOT_MAX_BODY_BYTES` (default 1 MiB) for JSON, or over the image limit (plus 256 KiB multipart overhead) for uploads |
| 429 | `RATE_LIMITED` | see above; honour `Retry-After` |
| 502 | `KEYCLOAK_ERROR` | member admin call to Keycloak failed |

## Concurrency control

Orders and members carry a `version`. `PATCH` and every order command (`reserve`, `confirm`, `cancel`, `ship`) send `expected_version` in the JSON body; a mismatch is `409 VERSION_CONFLICT`. Stock is protected separately by row locks in a fixed order ([ADR-002](../architecture/decisions/ADR-002-order-inventory-transaction.md)).

## Money, time and identifiers

- Money is an **integer number of rials**, sent as a string: `{"amount": "1250000", "currency": "IRR"}` ([ADR-007](../architecture/decisions/ADR-007-money-and-price.md)). Prices are frozen when stock is reserved.
- Timestamps are ISO-8601 in UTC; the UI shows Tehran time. Dashboard ranges are `from`/`to` instants (Tehran day boundaries computed by the client).
- Ids are UUIDs. Order numbers (`order_number`) are per-tenant counters for humans.

## Endpoint map

Roles: **A**dmin, **S**ales, **W**arehouse, **V**iewer — the authoritative matrix is [roles-and-permissions](../product/roles-and-permissions.md). `idem` = needs `Idempotency-Key`.

| Area | Method and path | Purpose | idem |
|---|---|---|---|
| Session | `GET /api/v1/me` | current user, organizations and roles | |
| | `POST /api/v1/auth/logout` | end session | |
| Orders | `GET …/orders` | list (filter, page) | |
| | `POST …/orders` | create draft (`customer_id`, `lines[]`) | ✓ |
| | `GET …/orders/{id}` | one order with lines | |
| | `PATCH …/orders/{id}` | edit a draft (`expected_version`) | ✓ |
| | `POST …/orders/{id}/reserve` | reserve stock for all lines | ✓ |
| | `POST …/orders/{id}/confirm` | confirm a reserved order | ✓ |
| | `POST …/orders/{id}/ship` | ship (full shipment) | ✓ |
| | `POST …/orders/{id}/cancel` | cancel, release stock | ✓ |
| | `GET …/orders/{id}/timeline` | status history | |
| Catalog | `GET/POST …/products`, `PATCH …/products/{id}` | products (per-tenant unique SKU) | ✓ on writes |
| | `GET/POST …/customers`, `PATCH …/customers/{id}` | customers | ✓ on writes |
| Images | `GET/POST …/products/{id}/images`, `POST …/images/reorder` | product images (extension, [ADR-010](../architecture/decisions/ADR-010-product-images-extension.md)) | ✓ on writes |
| | `GET …/images/{id}/file`, `…/thumbnail`, `POST …/images/{id}/primary`, `DELETE …/images/{id}` | serve / set primary / delete | ✓ on writes |
| Inventory | `GET …/inventory`, `GET …/inventory/movements` | positions and ledger | |
| | `POST …/inventory/receipts`, `POST …/inventory/adjustments` | stock in / signed correction | ✓ |
| Dashboard | `GET …/dashboard?from=…&to=…` | KPIs, status counts, trend, recent orders, low stock | |
| Notifications | `GET …/notifications`, `POST …/notifications/{id}/read` | in-app notifications | |
| Members (admin) | `GET/POST …/members`, `PATCH …/members/{id}`, `POST …/members/{id}/reset-password` | list, create (Keycloak user), role / active, password reset | ✓ on writes |
| Audit (admin) | `GET …/audit-log` | paged audit trail; filters `action_type`, `action_prefix`, `entity_type`, `entity_id`, `actor_user_id`, `created_from`, `created_to`; `page`, `page_size ≤ 100` | |

`…` stands for `/api/v1/tenants/{tenant_id}`.

## Example: reserve an order

```http
POST /api/v1/tenants/6b0c…/orders/0f3a…/reserve HTTP/1.1
Cookie: stockpilot_session=…; stockpilot_csrf=abc
X-CSRF-Token: abc
Idempotency-Key: 3f1c2a8e-5d4b-4a53-9a39-0c1f8a7b6e21
Content-Type: application/json

{ "expected_version": 3 }
```

`200` returns the order with `status: "RESERVED"`, a new `version` and `expires_at` 30 minutes ahead. If one line is short: `409 INSUFFICIENT_STOCK` and nothing changes. Cookie names default to `stockpilot_session` and `stockpilot_csrf` (`STOCKPILOT_SESSION_COOKIE_NAME`, `STOCKPILOT_CSRF_COOKIE_NAME`).

## Audit entries

Every create, change and command writes a `platform.audit_log` row (actor, tenant, `action_type`, entity type and id, a JSON payload summary — never secrets or passwords). Admins read them with `GET …/audit-log` or the **گزارش ممیزی** page in the UI.

## Events (internal)

Commands also write versioned events to the Outbox (`order.draft_created`, `order.draft_updated`, `order.reserved`, `order.confirmed`, `order.shipped`, `order.cancelled`, `order.expired`). They are not a public API; the envelope is documented in [ADR-005](../architecture/decisions/ADR-005-outbox-inbox.md).
