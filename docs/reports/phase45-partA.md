# Phase 4.5 Part A — UI polish + members/order_number/dashboard

Date: 2026-11-25  
Scope: optional customer address; MoneyInput + `formatRial`; landing sticky footer + Features page; dashboard from API with charts; Jalali/link/timeline consistency; admin member create via Keycloak (temp password once); per-tenant `order_number` counters; inactive membership loses access immediately. **No commit.**

## Result

**Pass.** Full gate green. Temporary passwords stay in React local state only (cleared on dialog close); API create/reset responses do not echo passwords. `require_actor` / org list honor `memberships.is_active` on every request.

## Final test counts

| Check | Result |
|---|---|
| `migrate` (dev app DB) | head **`0018_membership_active`** |
| `backend-checks` | **257 passed** |
| `frontend-checks` (Vitest) | **94 passed** (37 files) |
| Playwright e2e (`-p stockpilot-e2e`) | **9 passed** |
| Gitleaks (`zricethezav/gitleaks:v8.21.2 --no-git`) | **no leaks found** |

## What shipped

| Slice | Behaviour |
|---|---|
| Money / Jalali / links | `MoneyInput`, thousands display, Tehran Jalali helpers, MUI link theme |
| Customers | Optional `address` / `city` / `postal_code` (migration + API + create/edit UI) |
| Orders | Per-tenant `sales.order_number_counters` UPSERT `RETURNING`; concurrency test (unique gap-tolerant; tenants each start at 1) |
| Dashboard | API-backed counts, shipped IRR sum, charts, Jalali range presets |
| Landing | Sticky footer; **امکانات** → `/features` page |
| Timeline / polish | Order timeline Jalali; RTL/page consistency sweep |
| Members | Keycloak user-admin create/reset; role/deactivate; `is_active` RLS/query filter; temp password shown once in UI |

Migrations: `0016` customer address, `0017` order_number counters, `0018` membership `is_active`.

## Screenshots

Directory: [`docs/reports/phase45-partA-screenshots/`](phase45-partA-screenshots/)

**Before** = prior Phase 4.5 gallery (run 3 / 3.5). **After** = this Part A build (dark desktop). Features has no prior page (new).

| Page | Before | After |
|---|---|---|
| Landing | [before/landing-dark-desktop.png](phase45-partA-screenshots/before/landing-dark-desktop.png) | [after/landing-dark-desktop.png](phase45-partA-screenshots/after/landing-dark-desktop.png) |
| Features | *(new page)* | [after/features-dark-desktop.png](phase45-partA-screenshots/after/features-dark-desktop.png) |
| Dashboard | [before/dashboard-dark-desktop.png](phase45-partA-screenshots/before/dashboard-dark-desktop.png) | [after/dashboard-dark-desktop.png](phase45-partA-screenshots/after/dashboard-dark-desktop.png) |
| Customers | — | [after/customers-dark-desktop.png](phase45-partA-screenshots/after/customers-dark-desktop.png) |
| Customers edit | [before/customers-edit-dark-desktop.png](phase45-partA-screenshots/before/customers-edit-dark-desktop.png) | [after/customers-edit-dark-desktop.png](phase45-partA-screenshots/after/customers-edit-dark-desktop.png) |
| Orders new | [before/orders-new-dark-desktop.png](phase45-partA-screenshots/before/orders-new-dark-desktop.png) | [after/orders-new-dark-desktop.png](phase45-partA-screenshots/after/orders-new-dark-desktop.png) |
| Orders list | [before/orders-list-dark-desktop.png](phase45-partA-screenshots/before/orders-list-dark-desktop.png) | [after/orders-list-dark-desktop.png](phase45-partA-screenshots/after/orders-list-dark-desktop.png) |
| Orders detail | [before/orders-detail-dark-desktop.png](phase45-partA-screenshots/before/orders-detail-dark-desktop.png) | [after/orders-detail-dark-desktop.png](phase45-partA-screenshots/after/orders-detail-dark-desktop.png) |
| Members | [before/members-dark-desktop.png](phase45-partA-screenshots/before/members-dark-desktop.png) | [after/members-dark-desktop.png](phase45-partA-screenshots/after/members-dark-desktop.png) |
| Members create | — | [after/members-create-dark-desktop.png](phase45-partA-screenshots/after/members-create-dark-desktop.png) |

## Security notes (Part A)

- Keycloak admin client secret: compose default / untracked `.secrets/keycloak_user_admin_client_secret` (gitignored). Not committed.
- Create/reset member API body may accept a password; response and audit payloads do not store or echo it. UI keeps revealed password only in component state and clears on dialog close.

## Gate commands used

```powershell
docker compose -f compose.yaml -f compose.dev.yaml run --rm migrate
docker compose -f compose.yaml -f compose.dev.yaml --profile test run --rm backend-checks
docker compose -f compose.yaml -f compose.dev.yaml --profile test run --rm frontend-checks
docker compose -p stockpilot-e2e -f compose.yaml -f compose.e2e.yaml --profile test run --rm e2e
docker compose -p stockpilot-e2e -f compose.yaml -f compose.e2e.yaml --profile test down
docker run --rm -v "${PWD}:/repo" -w /repo zricethezav/gitleaks:v8.21.2 detect --source . --no-git --config .gitleaks.toml
```

No `docker compose down -v`, no volume deletion, no data purge, no host ports in 8084–8183, no commit.
