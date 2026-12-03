# Demo script (about 10 minutes)

Shows the whole main path on the development stack with the synthetic demo data. Use two browser windows (or one normal and one private) so two organizations are visible at once.

**Before the demo** (once, ~3 min): bring the stack up as in the [README quickstart](../README.md), then load the sample data:

```bash
DC="docker compose -f compose.yaml -f compose.dev.yaml"          # prefix with sudo if needed
$DC run --rm ops python -m stockpilot.bootstrap.ops seed-demo     # development only
```

Demo users, password `Passw0rd!` (demo-only): `admin@aftab.test`, `sales@aftab.test`, `warehouse@aftab.test` (organization **Aftab**), `admin@baran.test`, `viewer@baran.test` (organization **Baran**).

| Min | Step | What to show / say | Expected |
|---|---|---|---|
| 0:00 | Landing page → **ورود به سامانه** | Persian RTL UI, light/dark toggle; login goes to Keycloak (passwords never reach the app) | Keycloak form, then the organization picker |
| 1:00 | Window 1: log in as `sales@aftab.test` → pick **Aftab** | Dashboard: KPIs, trend, low stock | Aftab's data only |
| 1:45 | Window 2: log in as `admin@baran.test` → pick **Baran** | Same product SKU exists in both companies with different stock and customers | **Isolation:** each window sees only its own organization; open an Aftab order URL in the Baran window → 404 page |
| 3:00 | Window 1: **سفارش‌ها → سفارش جدید** — choose a customer, add 3 lines | Draft price is an *estimate* ("جمع تخمینی با قیمت جاری"); stock is not reserved yet | Draft saved |
| 4:00 | Increase one line above the available stock → **رزرو** | Insufficient stock: the message names the product and the quantity available; nothing is reserved (check the inventory page) | `409 INSUFFICIENT_STOCK`, order stays DRAFT |
| 5:00 | Fix the quantity → **رزرو** | Prices are frozen, countdown to the 30-minute deadline appears; available stock drops, physical stays | Status RESERVED |
| 5:45 | **تأیید** (confirm) | Timeline shows each step and who did it | Status CONFIRMED |
| 6:15 | Log in as `warehouse@aftab.test` → open the order → **ارسال** | Only the warehouse role can ship; sales sees no ship button (and the API refuses it) | Status SHIPPED; physical and reserved stock fall by the same amount |
| 7:00 | Stop the queue: `$DC stop rabbitmq` | The app keeps working | |
| 7:15 | As sales, create and reserve another order | Orders are saved while RabbitMQ is down (`curl localhost:8200/health/ready` is still 200) | Order RESERVED; notification does **not** appear yet |
| 8:15 | `$DC start rabbitmq` (then `$DC up -d --wait relay worker` if they stopped) | The Outbox publishes the waiting events; the Inbox prevents duplicates | Notification bell shows exactly one entry per event |
| 9:00 | As `admin@aftab.test`: **گزارش ممیزی** | Every command is in the audit trail with actor and time | Audit rows for the demo orders |
| 9:30 | Wrap-up | Tests (327 backend / 116 frontend / 9 e2e), CI green, runbooks, restore drill RTO 8.7 s ([evidence](reports/final-evidence.md)) | |

**Cancel / expiry variant (optional, +2 min):** reserve an order and cancel it — stock returns exactly once (cancel again: no further change). For expiry, reserve and wait, or use the dev time helper described in `docs/reports/t12-week5.md`; confirming after the deadline returns `409 RESERVATION_EXPIRED` and the stock is released.

**If something goes wrong:** `$DC ps`, `$DC logs api relay worker`, [runbooks](runbooks/README.md). Never use `down -v`.
