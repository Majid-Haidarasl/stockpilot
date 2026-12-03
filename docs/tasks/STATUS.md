# Status

Last updated: 2026-12-03. Latest CI: green on `main` (see the badge in the [README](../../README.md)).

## Tasks

| Task | Status | Notes / evidence |
|---|---|---|
| T01 | Done | Product docs + ADR-001..008 |
| T02 | Done | Monorepo, Compose, API health, RTL shell |
| T03 | Done | Postgres 17, roles, Alembic, ready check |
| T04 | Done | Ruff / mypy / Import Linter / pytest, ESLint / tsc / Vitest, CI workflow |
| T05 | Done | Keycloak, OIDC + PKCE, opaque sessions, `/api/v1/me`, logout CSRF |
| T06 | Done | Tenants / memberships, ActorContext, forced RLS, ops bootstrap, last-admin lock |
| T07 | Done | Products / customers APIs + Persian UI, integer IRR strings, per-tenant SKU |
| T08 | Done | Stock positions / movements, receipts / adjustments, ledger UI, seed-demo |
| T09 | Done | `InventoryCommands.reserve_all`, concurrency + shortfall tests |
| T10 | Done | Order domain + draft APIs, clock / scheduler skeleton |
| T11 | Done | Shared UoW cycle, idempotency + Outbox, lock order (ADR-002), expiry scheduler |
| T12 | Done | Order UI, dashboard, members, Playwright e2e — [report](../reports/t12-week5.md) |
| T13 | Done | RabbitMQ + Celery, Relay, Worker, Inbox, failed_jobs replay, notifications — reports [5.1](../reports/phase5-run5_1.md), [5.2](../reports/phase5-run5_2.md), [5.3](../reports/phase5-run5_3.md) |
| T14 | Done | Scheduler, heartbeats, Prometheus / Grafana / Alertmanager — reports [5.4](../reports/phase5-run5_4.md), [6.1](../reports/phase6-run6_1.md) |
| T15 | Done (local) | Production compose + Caddy, restic backup, restore drill, Locust load test, Outbox drain fix — reports [6.2](../reports/phase6-run6_2.md), [6.3](../reports/phase6-run6_3.md), [6.4](../reports/phase6-run6_4.md), [6.5](../reports/phase6-run6_5.md). Not deployed to a real server; backup destination is the **practice** repository |
| T16 | In progress | Delivery docs, evidence and acceptance walk-through: see below and [final-evidence](../reports/final-evidence.md) |

## Hardening and polish after T15 (Phases A–E)

| Phase | Scope | State |
|---|---|---|
| A (4.5) | Member administration, order numbers, dashboard from API, landing / features pages, product images (ADR-010, ADR-011) | Done — [report](../reports/phase45-partA.md) |
| B | Green CI, application layer with module ports (ADR-012), `Idempotency-Key` on all commands, per-session rate limit, JSON logs + trace ids, audit-log API and page, coverage gate, session revocation on sensitive events, React Hook Form + Zod member form | Done |
| C | Desktop-first redesign (indigo / cyan system, landing, features, login, shell, dashboard, states); before/after screenshots in [`docs/screenshots/`](../screenshots/README.md) | Done |
| D | README (English + Persian, Windows + Fedora), architecture diagrams, API guide, runbooks, evidence, repo metadata | Done — this commit |
| E | Re-read the specification, close small gaps (problem+json everywhere with `instance`/`trace_id`, error model in OpenAPI, request body limit, session revocation on restore, demo script), final gate | Done — this commit |

## Numbers

| Check | Value |
|---|---|
| Backend tests | 339 (core domain + application coverage gate ≥ 85 %, measured 89.7 %; overall 70.9 %) |
| Frontend tests | 116 in 43 files |
| e2e (Playwright) | 9 scenarios, run in CI in an isolated Compose project |
| Gitleaks | clean (CI job and local) |
| ADRs | 12, all Accepted (ADR-002 and ADR-005 were accepted in principle and confirmed at implementation) |

## Known gaps (also tracked in the final report)

- No real server deployment, release-downtime measurement or GHCR digest promotion has been performed; images were built and tagged locally.
- Backups were only exercised against the **practice** restic repository, not an independent off-host store.
- Load test is a documented down-scale of the reference scenario (1,000 products, 10 tenants, same-host load generator).
- The scripted restore drill is PowerShell (`infra/backup/restore-drill.ps1`); on Linux the equivalent manual commands are in [data-corruption.md](../runbooks/data-corruption.md) and [backup-restore.md](../runbooks/backup-restore.md).
- No contract-test suite for adapters (`backend/tests/contracts`); adapters are covered by integration tests. <!-- PHASE-E -->
- No PostgreSQL connection/lock or disk-space alerts: there is no exporter for them in the stack (the other §21 alerts exist).
- Mobile layout is only guaranteed not to break at 390 px; it is not polished.
- Keycloak back-channel / global instant logout policy is an open decision (ADR-004).

Commits and pushes are done by the developer; reports of each phase are in `docs/reports/`.
