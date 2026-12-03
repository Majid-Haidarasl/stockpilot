# StockPilot

[![CI](https://github.com/Majid-Haidarasl/stockpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/Majid-Haidarasl/stockpilot/actions/workflows/ci.yml)

**English** · [فارسی](#استاک‌پایلوت)

Multi-tenant order and inventory management for small and medium distribution companies, with a Persian, right-to-left web UI. A student project (not deployed); built to the standard of a small production system: tenant isolation in the database, transactional stock reservation, an outbox for reliable notifications, audit history, backup and a timed restore drill.

| Landing (after the Phase C redesign) | Dashboard |
|---|---|
| ![Landing page](docs/screenshots/after/landing-fold-light.png) | ![Dashboard](docs/screenshots/after/dashboard-dark.png) |

More: [before / after gallery](docs/screenshots/README.md) — [`before/`](docs/screenshots/before/) and [`after/`](docs/screenshots/after/) (every page, light and dark, desktop 1440×900).

## What it does

1. **sales** creates a customer order (draft).
2. The system **reserves** available stock for the whole order (all or nothing).
3. **sales** confirms the order.
4. **warehouse** ships it (full shipment only).

If the reservation expires (30 minutes) or the order is cancelled, reserved stock goes back. Every business command is idempotent (`Idempotency-Key`), audited and tenant-scoped.

Highlights: organizations are isolated by PostgreSQL row-level security (forced, tested as the runtime role) · Keycloak login (OIDC + PKCE) with an opaque server-side session · four roles (admin, sales, warehouse, viewer) · Outbox → RabbitMQ/Celery → Inbox for notifications that survive a queue outage · audit-log page for admins · integer-rial money · product images (a deliberate extension, see [ADR-010](docs/architecture/decisions/ADR-010-product-images-extension.md)) · Prometheus/Grafana alerts · restic backup with a scripted restore drill.

## Requirements

- Docker with Compose **≥ 2.24** (the Compose files use `!reset`). Everything runs in containers; **do not** install project Python or Node on the host.
- ≈ 8 GB RAM for the Docker engine.

### Windows 11 (Docker Desktop, PowerShell)

Use a short path without spaces, e.g. `C:\dev\stockpilot`.

```powershell
copy .env.example .env
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait postgres
docker compose -f compose.yaml -f compose.dev.yaml build migrate ops api
docker compose -f compose.yaml -f compose.dev.yaml run --rm migrate
docker compose -f compose.yaml -f compose.dev.yaml run --rm ops
docker compose -f compose.yaml -f compose.dev.yaml up -d --build --wait keycloak api frontend-dev
```

> **Hyper-V reserved ports.** Windows often reserves port ranges for Hyper-V/WSL (`netsh interface ipv4 show excludedportrange protocol=tcp`). That is why the defaults are **API 8200** and **Keycloak 8180** (not 8000/8080). If Compose still reports *"ports are not available"* for PostgreSQL, set `POSTGRES_HOST_PORT=15432` in `.env` and connect tools to `localhost:15432`. All host ports are variables in `.env.example`.

### Fedora (Docker Engine, SELinux enforcing)

```bash
sudo dnf install -y moby-engine docker-compose docker-buildx   # Compose v2 comes from the docker-compose package
sudo systemctl enable --now docker
# optional: sudo usermod -aG docker "$USER" (then log in again); otherwise prefix docker with sudo below

git clone https://github.com/Majid-Haidarasl/stockpilot.git && cd stockpilot
cp .env.example .env

# SELinux: the dev override bind-mounts source directories. Label them once so containers can read them.
sudo chcon -Rt container_file_t backend frontend tests/e2e docs infra
```

Do **not** add `:Z` to the bind mounts: it gives each mount a private label, and `api`, `relay`, `worker` and `scheduler` all mount `backend/src`, so all but one would lose access. `chcon` (or `--security-opt label=disable` for a one-off `docker run`) keeps the label shared.

```bash
D="docker compose -f compose.yaml -f compose.dev.yaml"      # prefix with sudo if you are not in the docker group
$D up -d --wait postgres
$D build migrate ops api
$D run --rm migrate
$D run --rm ops
$D up -d --build --wait keycloak api frontend-dev
```

### Open the app

| What | URL |
|---|---|
| UI | http://localhost:5173 |
| API live / ready | http://localhost:8200/health/live · http://localhost:8200/health/ready |
| API docs (Swagger) | http://localhost:8200/docs |
| Keycloak (dev) | http://localhost:8180 |

Optional demo data (development only): `$D run --rm ops python -m stockpilot.bootstrap.ops seed-demo`.

Demo users, password `Passw0rd!` (a documented **demo-only** value): `admin@aftab.test`, `sales@aftab.test`, `warehouse@aftab.test`, `admin@baran.test`, `viewer@baran.test`. Login: http://localhost:5173/login → Keycloak → organization picker → dashboard.

## Quality checks

```bash
$D --profile test run --rm --build backend-checks    # ruff, mypy, import-linter, pytest + coverage gate
$D --profile test run --rm --build frontend-checks   # OpenAPI drift, eslint, tsc, vitest
```

Current numbers: **327** backend tests (core domain/application coverage gate ≥ 85 %), **116** frontend tests, 9 Playwright e2e scenarios. CI runs the same checks plus Gitleaks and the e2e suite on every push.

### End-to-end (Playwright)

Runs in an isolated Compose project so the normal dev stack on 8200 / 8180 / 5173 is untouched. Do **not** include `compose.dev.yaml`.

```bash
docker compose -p stockpilot-e2e -f compose.yaml -f compose.e2e.yaml --profile test build
docker compose -p stockpilot-e2e -f compose.yaml -f compose.e2e.yaml --profile test run --rm e2e
```

Stop that project with `docker compose -p stockpilot-e2e … down` **without `-v`**. Never delete volumes.

## Architecture in one picture

```mermaid
flowchart LR
  B[Browser<br/>React + MUI RTL] -->|session cookie + CSRF| API[FastAPI API]
  B -->|OIDC + PKCE| KC[Keycloak]
  API -->|server-side token exchange| KC
  API --> PG[(PostgreSQL 17<br/>FORCE RLS)]
  API -- same transaction --> OB[(platform.outbox)]
  OB --> RL[Relay] --> MQ[[RabbitMQ]] --> WK[Celery worker]
  WK --> IB[(platform.inbox + notifications)]
  SCH[Scheduler] -->|expire reservations| PG
```

Full diagrams (modules, order transaction, outbox, tenant isolation, deployment): [docs/architecture/overview.md](docs/architecture/overview.md).

## Documentation map

| Topic | Where |
|---|---|
| Architecture diagrams | [docs/architecture/overview.md](docs/architecture/overview.md) |
| Decisions (ADR-001…012) | [docs/architecture/decisions/](docs/architecture/decisions/README.md) |
| HTTP API (conventions, endpoints, errors) | [docs/api/README.md](docs/api/README.md) · machine-readable [frontend/openapi.json](frontend/openapi.json) |
| Product language, roles, order lifecycle | [docs/product/](docs/product/README.md) |
| Runbooks | [docs/runbooks/](docs/runbooks/README.md): deploy, backup/restore, queue outage, worker stop, database slowness, data corruption, secret rotation |
| Demo script (10 min) | [docs/demo-script.md](docs/demo-script.md) |
| Status and evidence | [docs/tasks/STATUS.md](docs/tasks/STATUS.md) · [docs/reports/final-evidence.md](docs/reports/final-evidence.md) |
| Agent / engineering brief | [AGENTS.md](AGENTS.md) |

## Stack

| Area | Choice |
|---|---|
| Backend | Python 3.13, FastAPI, SQLAlchemy (sync), Alembic — modular monolith |
| Database | PostgreSQL 17, forced row-level security, separate roles for migrator / app / relay / metrics / backup |
| Auth | Keycloak 26 (OIDC + PKCE), opaque server-side session, CSRF token |
| Frontend | React + TypeScript + Vite + MUI v6 (RTL), TanStack Query, React Hook Form + Zod |
| Queue | RabbitMQ 4 + Celery, Outbox/Inbox |
| Edge / deploy | Caddy, Docker Compose, GHCR images, restic backups |
| Observability | JSON logs with request/trace ids, Prometheus, Grafana, Alertmanager |

## License

Not licensed for reuse yet (all rights reserved by the author). Student project.

---

<div dir="rtl" lang="fa">

# استاک‌پایلوت

[English](#stockpilot)

سامانهٔ چندسازمانی مدیریت سفارش و موجودی برای شرکت‌های پخش کوچک و متوسط، با رابط وب فارسی و راست‌به‌چپ. این یک پروژهٔ دانشجویی است (روی سرور واقعی مستقر نشده) ولی با استانداردهای یک سیستم کوچک عملیاتی ساخته شده: جداسازی داده‌ی سازمان‌ها در خود پایگاه‌داده، رزرو تراکنشی موجودی، Outbox برای اعلان‌های قابل‌اعتماد، تاریخچهٔ ممیزی، پشتیبان‌گیری و آزمایش زمان‌دار بازیابی.

| صفحهٔ اصلی (پس از بازطراحی فاز C) | داشبورد |
|---|---|
| ![صفحهٔ اصلی](docs/screenshots/after/landing-fold-light.png) | ![داشبورد](docs/screenshots/after/dashboard-dark.png) |

گالری کامل پیش و پس از بازطراحی: [`before/`](docs/screenshots/before/) و [`after/`](docs/screenshots/after/) (همهٔ صفحه‌ها، روشن و تیره، دسکتاپ).

## جریان کار

1. **فروش** سفارش مشتری را (پیش‌نویس) ثبت می‌کند.
2. سامانه موجودی قابل فروشِ **کل سفارش** را رزرو می‌کند (یا همه، یا هیچ).
3. **فروش** سفارش را تأیید می‌کند.
4. **انبار** آن را ارسال می‌کند (فقط ارسال کامل).

اگر مهلت رزرو (۳۰ دقیقه) تمام شود یا سفارش لغو شود، موجودی رزروشده برمی‌گردد. هر فرمان تجاری با `Idempotency-Key` تکرارپذیر، ممیزی‌شده و محدود به سازمان است.

## پیش‌نیازها

- Docker با Compose نسخهٔ **۲٫۲۴ یا بالاتر**. همه‌چیز در کانتینر اجرا می‌شود؛ روی میزبان Python یا Node **نصب نکنید**.
- حدود ۸ گیگابایت RAM برای موتور Docker.

### ویندوز ۱۱ (Docker Desktop و PowerShell)

پروژه را در مسیر کوتاه و بدون فاصله، مثلاً `C:\dev\stockpilot`، بگذارید.

```powershell
copy .env.example .env
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait postgres
docker compose -f compose.yaml -f compose.dev.yaml build migrate ops api
docker compose -f compose.yaml -f compose.dev.yaml run --rm migrate
docker compose -f compose.yaml -f compose.dev.yaml run --rm ops
docker compose -f compose.yaml -f compose.dev.yaml up -d --build --wait keycloak api frontend-dev
```

> **پورت‌های رزروشدهٔ Hyper-V.** ویندوز اغلب بازه‌هایی از پورت‌ها را برای Hyper-V/WSL رزرو می‌کند (`netsh interface ipv4 show excludedportrange protocol=tcp`). برای همین پیش‌فرض‌ها **API روی ۸۲۰۰** و **Keycloak روی ۸۱۸۰** است (نه ۸۰۰۰ و ۸۰۸۰). اگر Compose باز هم برای PostgreSQL خطای «ports are not available» داد، در `.env` مقدار `POSTGRES_HOST_PORT=15432` را بگذارید و ابزارها را به `localhost:15432` وصل کنید.

### فدورا (Docker Engine با SELinux در حالت enforcing)

```bash
sudo dnf install -y moby-engine docker-compose docker-buildx
sudo systemctl enable --now docker
# اختیاری: sudo usermod -aG docker "$USER" و ورود دوباره؛ وگرنه پیش از docker از sudo استفاده کنید

git clone https://github.com/Majid-Haidarasl/stockpilot.git && cd stockpilot
cp .env.example .env

# SELinux: فایل dev پوشه‌های سورس را bind-mount می‌کند؛ یک‌بار برچسب بزنید تا کانتینرها بتوانند بخوانند
sudo chcon -Rt container_file_t backend frontend tests/e2e docs infra
```

گزینهٔ `:Z` را روی bind mountها **نگذارید**: برچسب خصوصی می‌دهد و چون `api` و `relay` و `worker` و `scheduler` همگی `backend/src` را mount می‌کنند، همه به‌جز یکی دسترسی را از دست می‌دهند. `chcon` (یا `--security-opt label=disable` برای یک `docker run` موقت) برچسب را مشترک نگه می‌دارد.

```bash
D="docker compose -f compose.yaml -f compose.dev.yaml"      # اگر در گروه docker نیستید sudo اضافه کنید
$D up -d --wait postgres
$D build migrate ops api
$D run --rm migrate
$D run --rm ops
$D up -d --build --wait keycloak api frontend-dev
```

### باز کردن برنامه

| چه | نشانی |
|---|---|
| رابط کاربری | http://localhost:5173 |
| سلامت API | http://localhost:8200/health/live · http://localhost:8200/health/ready |
| مستندات API (Swagger) | http://localhost:8200/docs |
| Keycloak (توسعه) | http://localhost:8180 |

داده‌ی نمونه (فقط توسعه): `$D run --rm ops python -m stockpilot.bootstrap.ops seed-demo`.

کاربران نمونه با گذرواژهٔ `Passw0rd!` (مقدار **فقط‌نمایشی** و مستند): ‏`admin@aftab.test`، `sales@aftab.test`، `warehouse@aftab.test`، `admin@baran.test`، `viewer@baran.test`. مسیر ورود: http://localhost:5173/login ← Keycloak ← انتخاب سازمان ← داشبورد.

## بررسی کیفیت

```bash
$D --profile test run --rm --build backend-checks
$D --profile test run --rm --build frontend-checks
```

وضعیت فعلی: **۳۲۷** تست بک‌اند (آستانهٔ پوشش هستهٔ دامنه/کاربرد ≥ ۸۵٪)، **۱۱۶** تست فرانت‌اند و ۹ سناریوی e2e با Playwright. CI در هر push همین بررسی‌ها را به‌علاوهٔ Gitleaks و e2e اجرا می‌کند.

برای e2e از یک پروژهٔ Compose جدا استفاده می‌شود (دستورها در بخش انگلیسی). پروژه را با `down` **بدون `-v`** متوقف کنید و هرگز volume پاک نکنید.

## مستندات

| موضوع | محل |
|---|---|
| نمودارهای معماری | [docs/architecture/overview.md](docs/architecture/overview.md) |
| تصمیم‌های معماری (ADR) | [docs/architecture/decisions/](docs/architecture/decisions/README.md) |
| API | [docs/api/README.md](docs/api/README.md) |
| زبان محصول، نقش‌ها، چرخهٔ سفارش | [docs/product/](docs/product/README.md) |
| راهنمای عملیات (Runbook) | [docs/runbooks/](docs/runbooks/README.md) |
| اسکریپت دمو (۱۰ دقیقه) | [docs/demo-script.md](docs/demo-script.md) |
| وضعیت و شواهد | [docs/tasks/STATUS.md](docs/tasks/STATUS.md) · [docs/reports/final-evidence.md](docs/reports/final-evidence.md) |

</div>
