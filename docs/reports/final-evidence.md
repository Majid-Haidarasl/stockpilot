# Final evidence report

Date: 2026-12-03 · Repository: <https://github.com/Majid-Haidarasl/stockpilot> · Branch `main`

This report collects the measured evidence for the v1 delivery and states plainly what is **not** proven. Design goals that were never measured are not claimed as achieved.

## 1. Automated checks

| Check | Result | Where |
|---|---|---|
| Backend tests (pytest) | **339** passing; core domain + application coverage **89.7 %** (gate ≥ 85 %), overall 70.9 % | `backend-checks` image, CI job `backend-checks` |
| Static checks | ruff (lint + format), mypy, Import Linter (module contracts) pass | same |
| Frontend | eslint 0 errors, `tsc`, **116** Vitest tests in 43 files, OpenAPI drift check | CI job `frontend-checks` |
| End to end | **9** Playwright scenarios (main path, cancel ×2, expire, isolation, org switch, viewer rights, notifications, members) in an isolated Compose project | CI job `e2e` |
| Secret scan | Gitleaks: no leaks | CI job `gitleaks`, local `gitleaks.sh` |

Test growth during the hardening phases: backend 257 → 339, frontend 94 → 116.

## 2. Functional and safety evidence

| Property | Evidence |
|---|---|
| Tenant isolation | Forced RLS on tenant tables; runtime role is not owner and has no `BYPASSRLS`; isolation tests run as the runtime role; cross-tenant → 404 ([ADR-003](../architecture/decisions/ADR-003-tenant-isolation.md)); e2e `isolation.spec.ts`; RLS smoke after restore (fake tenant → 0 rows) |
| Stock correctness | Reserve/confirm/cancel/expire/ship in one transaction with fixed lock order (ADR-002); last-stock concurrency test run ×20; `ops balance-check` → **0 mismatches** after load and restore drills |
| Idempotency | `Idempotency-Key` required on all business commands; replay returns stored response; mismatch → 409 (tests in `tests/integration`) |
| Reliable notifications | Outbox → Relay → RabbitMQ → Worker → Inbox; cut-point and killed-worker tests; API ready during broker outage; controlled `failed_jobs` replay ([phase5-run5_3](phase5-run5_3.md)) |
| Sessions | Opaque server session, CSRF + Origin check, pre-login cookie revoked at login, revoked on password reset / role change / deactivation (`test_session_revocation.py`) |
| Brute force | Keycloak brute-force protection enabled on the realm |
| Audit | `platform.audit_log` for every command; admin API + UI page; no secrets in entries |
| Observability | JSON logs with `request_id` / `trace_id` / `tenant_id`; Prometheus metrics and alerts; alert proof: `StockpilotOutboxLagHigh` reached the alert sink and cleared after relay restart ([phase6-run6_1](phase6-run6_1.md)) |

## 3. Performance (initial load test, down-scaled)

Source: [`docs/evidence/initial-load-report.md`](../evidence/initial-load-report.md), [phase6-run6_4](phase6-run6_4.md), [phase6-run6_5](phase6-run6_5.md).

| Item | Value |
|---|---|
| Images | `stockpilot-backend:localprod` `sha256:f7b2c37879b8…`, `stockpilot-edge:localprod` `sha256:d53a72a8bda4…` (local build, not promoted from a registry) |
| Hardware | Windows 11 + Docker Desktop, i5-12400F (12 logical CPUs), 15.8 GiB RAM, SSD; Locust on the same Docker network |
| Data | 10 tenants, 1,000 products, 2,000 seed drafts (+ live orders) — **not** the 10k / 100k / 500k reference volume |
| Scenario | 20 min: warm-up → 15 virtual users steady → 30 VU spike; ≈ 70 % reads / 30 % commands |
| Steady read p95 | ≈ **39 ms** (goal < 300 ms) |
| Steady command p95 | ≈ **54 ms** (goal < 800 ms) |
| Errors | **0 %** (goal 5xx < 1 %) |
| Stock rule violations | **0** |
| Outbox drain | 74 → ≈ 2,422 events/min after the batch-publish fix (root cause: one AMQP connection and a 0.75 s poll per event) |

Interpretation: the goals are met on this smaller dataset and shared host. They are **not** proven at the reference volume or on a separate load generator.

## 4. Backup and restore

Source: [phase6-run6_3](phase6-run6_3.md), [backup-restore runbook](../runbooks/backup-restore.md).

| Item | Result |
|---|---|
| Backup | `pg_dump -Fc` of `stockpilot` and `keycloak` as the non-superuser `stockpilot_backup` + media volume, into an encrypted restic snapshot (`edd2b3ab`); heartbeat recorded; freshness alert at 14 h |
| Restore drill | Separate Compose project `stockpilot-restore`, new volumes only, fresh RabbitMQ; verified Alembic head, function owners, FORCE RLS, 123 products, a sampled image file, RLS smoke, `/health/live`, login redirect to Keycloak; published-without-Inbox rows re-published inside the restore project only |
| **Measured RTO** (restore + migrate + app plane) | **8.7 s** on warm volumes (scripted re-run); ≈ 24 s on the first scripted run |
| RPO | Backup interval is 12 h, so the worst-case loss is about 12 h plus the dump window; the design goal is 24 h |

Limits of this evidence: the repository was the **practice** volume on the same machine (not an independent off-host store); the dataset was small (123 products); times are from a warm laptop. The 2-hour RTO goal is met with a very large margin for this size, but a production-like drill is still open.

## 5. Documentation delivered

README (English + Persian, Windows + Fedora) · [architecture diagrams](../architecture/overview.md) · [12 ADRs](../architecture/decisions/README.md) · [API guide](../api/README.md) + `frontend/openapi.json` · [runbooks](../runbooks/README.md): deploy, backup/restore, queue outage, worker stop, database slowness, data corruption, secret rotation · [product docs](../product/README.md) · before/after [screenshots](../screenshots/README.md) · per-phase reports in `docs/reports/`.

## 6. Known limits and open items

1. **Not deployed.** No real server, TLS certificate, DNS, or release-downtime measurement. The production compose and Caddy edge were proven only on a local prod-like project (published ports: edge 80/443; `/metrics` returns 404 through the edge).
2. **Registry promotion not exercised.** The release workflow exists, but images in the evidence were built locally; digests are local digests.
3. **Off-host backup not exercised** (practice repository only).
4. **Load test is down-scaled** (see §3).
5. **Restore drill script is PowerShell-only**; Linux users follow the manual steps in the runbooks.
6. **Keycloak global logout policy** (back-channel) remains an open decision in ADR-004; do not claim instant cross-service logout.
7. **Overall backend coverage is 70.9 %** (core 89.7 %); adapters and bootstrap are covered mainly by integration and e2e tests.
8. **Frontend:** a pre-existing peer-dependency conflict between `date-fns-jalali` and `@mui/x-date-pickers` requires `--force` when regenerating the lock file; mobile layouts are checked to not break but are not polished (desktop-first by decision).
9. **Product images** are a deliberate extension beyond the original specification ([ADR-010](../architecture/decisions/ADR-010-product-images-extension.md)); member administration through Keycloak is a recorded deviation ([ADR-011](../architecture/decisions/ADR-011-admin-member-management.md)).

The acceptance checklist (AGENTS.md §26) is walked item by item in Phase E; any item without evidence above is listed there as a gap rather than ticked.

## 7. Phase E: specification re-read

The specification was re-read section by section against the repository. Small gaps closed in this phase: every error (including framework 401/403/404/405/422) is `application/problem+json` with `instance` and `trace_id`; the error model and the 401/403/404/422 (and 409/429 on writes) responses are in the OpenAPI document; a request body limit (413 `PAYLOAD_TOO_LARGE`, `STOCKPILOT_MAX_BODY_BYTES`); `restore.sh` revokes all restored sessions (spec §22); a timed 10-minute [demo script](../demo-script.md). 12 new backend tests. Remaining gaps are listed in section 6 and in [STATUS.md](../tasks/STATUS.md). <!-- PHASE-E -->
