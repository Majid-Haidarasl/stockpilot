# Architecture overview

Diagrams for the whole system. Decisions and their reasons are in the [ADRs](decisions/README.md); this page shows how the parts fit. All diagrams are Mermaid and render on GitHub.

## 1. Containers

One releasable backend image runs as four processes (API, relay, worker, scheduler) — see [ADR-001](decisions/ADR-001-modular-monolith.md).

```mermaid
flowchart TB
  subgraph Browser
    SPA[React + TS + MUI RTL<br/>TanStack Query]
  end
  subgraph Edge["Edge (production: Caddy, TLS)"]
    CADDY[Caddy reverse proxy]
  end
  subgraph App["Backend image (one codebase, four processes)"]
    API[api<br/>FastAPI :8000 · metrics :8001 internal]
    RELAY[relay<br/>Outbox → RabbitMQ]
    WORKER[worker<br/>Celery consumer + Inbox]
    SCHED[scheduler<br/>expire reservations, heartbeats]
  end
  KC[Keycloak 26<br/>users, passwords, OIDC]
  PG[(PostgreSQL 17<br/>stockpilot + keycloak DBs)]
  MQ[[RabbitMQ 4]]
  MEDIA[(media volume<br/>product images)]
  subgraph Obs["Profile: observability"]
    PROM[Prometheus] --> GRAF[Grafana]
    PROM --> AM[Alertmanager]
  end
  subgraph Bak["Profile: backup"]
    BK[backup job<br/>pg_dump + restic]
  end

  SPA --> CADDY --> API
  CADDY --> KC
  SPA -. dev: direct .-> API
  API --> PG
  API --> MEDIA
  API -->|admin API: create user, reset password| KC
  KC --> PG
  RELAY --> PG
  RELAY --> MQ
  MQ --> WORKER --> PG
  SCHED --> PG
  PROM -. scrape .-> API
  PROM -. scrape .-> MQ
  BK --> PG
  BK --> MEDIA
```

## 2. Backend modules and layers

Inside the monolith each module has `domain → application → adapters`. Modules talk only through public **ports** ([ADR-012](decisions/ADR-012-application-layer-and-module-ports.md)); Import Linter fails CI if a module reaches into another's internals.

```mermaid
flowchart LR
  subgraph access["access (identity, tenants, members, audit, sessions)"]
    a1[domain] --> a2[application] --> a3[adapters]
  end
  subgraph catalog["catalog (products, customers, images)"]
    c1[domain] --> c2[application] --> c3[adapters]
  end
  subgraph inventory["inventory (stock positions, movements)"]
    i1[domain] --> i2[application] --> i3[adapters]
  end
  subgraph sales["sales (orders, dashboard)"]
    s1[domain] --> s2[application] --> s3[adapters]
  end
  subgraph notifications["notifications (inbox, notifications)"]
    n1[domain] --> n2[application] --> n3[adapters]
  end
  plat["platform: settings, UnitOfWork, outbox/inbox, idempotency, rate limit, logging, tracing"]

  s2 -- InventoryCommands port --> i2
  s2 -- catalog read port --> c2
  n2 -- consumes events --> plat
  access --- plat
  catalog --- plat
  inventory --- plat
  sales --- plat
  notifications --- plat
```

## 3. One order command in one transaction

Reserve, confirm, cancel, expire and ship change the order, the stock, the audit row, the idempotency record and the Outbox row in **one PostgreSQL transaction** ([ADR-002](decisions/ADR-002-order-inventory-transaction.md)). Locks are taken in a fixed order to avoid deadlocks.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as API (use case)
  participant DB as PostgreSQL

  B->>A: POST /orders/{id}/reserve<br/>Idempotency-Key, X-CSRF-Token
  A->>A: session → ActorContext, role check, rate limit
  A->>DB: BEGIN - SET LOCAL app.tenant_id / app.user_id
  A->>DB: idempotency key: claim or return stored response
  A->>DB: lock order, then stock positions (fixed order)
  alt enough stock for every line
    A->>DB: reserve all lines, order → RESERVED (expires_at = now + 30 min)
    A->>DB: INSERT audit_log, INSERT outbox (order.reserved)
    A->>DB: store response under the idempotency key - COMMIT
    A-->>B: 200 order
  else shortfall
    A->>DB: ROLLBACK (nothing reserved)
    A-->>B: 409 INSUFFICIENT_STOCK (problem+json, per-line detail)
  end
```

## 4. Outbox → RabbitMQ → Inbox

Notifications never depend on RabbitMQ being up when the order is saved ([ADR-005](decisions/ADR-005-outbox-inbox.md)). The API stays ready during a queue outage; events wait in `platform.outbox`.

```mermaid
flowchart LR
  TX[(order transaction)] -->|same commit| OB[(platform.outbox<br/>published_at = NULL)]
  OB -->|claim batch<br/>FOR UPDATE SKIP LOCKED + lease| RL[Relay]
  RL -->|publisher confirms, mandatory flag| MQ[[RabbitMQ queue]]
  RL -->|mark published| OB
  MQ --> W[Celery worker]
  W -->|INSERT … ON CONFLICT DO NOTHING<br/>key = event_id| IB[(platform.inbox)]
  W --> N[(notifications)]
  W -. retries exhausted .-> FJ[(platform.failed_jobs)]
  FJ -. ops replay-failed-jobs --confirm .-> RL
```

Duplicates are harmless: the Inbox is keyed by `event_id`, so a replayed or re-published event creates one notification.

## 5. Tenant isolation, layer by layer

```mermaid
flowchart TB
  R[Request] --> S[1 · Session → user]
  S --> M[2 · Membership lookup: is_active and role for this tenant]
  M --> P[3 · Permission check per route<br/>cross-tenant → 404, missing role → 403]
  P --> L[4 · SET LOCAL app.tenant_id in the transaction]
  L --> RLS[5 · PostgreSQL FORCE ROW LEVEL SECURITY<br/>runtime role stockpilot_app is not the owner and has no BYPASSRLS]
  RLS --> FK[6 · Composite foreign keys include tenant_id]
```

Even a bug in layers 1–3 cannot read another organization's rows, because layer 5 filters them. Isolation tests run as the runtime role ([ADR-003](decisions/ADR-003-tenant-isolation.md), [database roles](database-roles.md)).

## 6. Login and session

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant K as Keycloak
  B->>A: GET /auth/login
  A-->>B: 302 to Keycloak (state, PKCE challenge)
  B->>K: authenticate (password never reaches StockPilot)
  K-->>B: 302 /auth/callback?code=…
  B->>A: GET /auth/callback
  A->>K: exchange code (+ verifier) - validate iss, nonce, signature
  A->>A: revoke any pre-login session cookie - create new opaque session (SHA-256 of cookie stored)
  A-->>B: Set-Cookie session (HttpOnly, SameSite=Lax) + CSRF cookie
  B->>A: mutating call with X-CSRF-Token + Origin check
```

Sessions end after 30 min idle or 8 h absolute, and are revoked on logout, password reset, role change and deactivation ([ADR-004](decisions/ADR-004-login-and-session.md), [ADR-011](decisions/ADR-011-admin-member-management.md)).

## 7. Single-server deployment

```mermaid
flowchart TB
  subgraph VPS["One Linux host · Docker Compose (compose.yaml + compose.prod.yaml)"]
    EDGE[edge: Caddy :80/:443]
    API2[api] & REL[relay] & WRK[worker] & SCH2[scheduler]
    KC2[keycloak]
    PG2[(postgres)]
    MQ2[[rabbitmq]]
    OBS[observability profile<br/>Grafana on 127.0.0.1 only]
    BKS[backup-scheduler<br/>every 12 h]
  end
  GHCR[(GHCR images<br/>tagged by git sha)] --> VPS
  BKS -->|restic, encrypted| OFF[(independent object store / SFTP)]
  USER[Users] -->|HTTPS| EDGE
```

Only 80/443 are published. Metrics, RabbitMQ management, Postgres and Prometheus are never exposed ([deploy runbook](../runbooks/deploy.md), [ADR-008](decisions/ADR-008-single-server-deploy.md)). Design goals RPO ≤ 24 h and RTO ≤ 2 h; the measured restore drill is in [final-evidence](../reports/final-evidence.md).

## 8. Frontend structure

```mermaid
flowchart LR
  APP[App + Router] --> PAGES[features/*<br/>home, auth, orgs, dashboard, orders, products, customers, inventory, members, audit, notifications]
  PAGES --> UI[shared/ui<br/>TenantShell, DataTable, StatCard, Empty/Error/Loading states, BrandMark]
  PAGES --> Q[TanStack Query<br/>keys per tenant]
  Q --> API3[shared/api apiFetch<br/>CSRF + Idempotency-Key + problem+json errors]
  UI --> THEME[theme<br/>indigo palette, Vazirmatn, RTL via emotion cache]
```

The frontend types are checked against `frontend/openapi.json` in CI (`check:openapi-drift`).
