# Runbook — a worker, relay or scheduler stopped

Applies to the three background processes that share the backend image: **relay** (Outbox → RabbitMQ), **worker** (Celery consumer → Inbox → notifications) and **scheduler** (reservation expiry). The API keeps working without them: orders are saved and events wait in `platform.outbox`; `/health/ready` stays 200. Broker-level problems are in [queue-outage.md](queue-outage.md).

## What each stop looks like

| Stopped | User-visible effect | Signal |
|---|---|---|
| **worker** | orders fine; notifications stop appearing; RabbitMQ queue depth grows | `StockpilotHeartbeatStaleWorker`, `StockpilotQueueDepthHigh` |
| **relay** | orders fine; notifications stop; queue stays empty; Outbox backlog grows | `StockpilotHeartbeatStaleRelay`, `StockpilotOutboxLagHigh` |
| **scheduler** | expired reservations are not released; stock stays reserved past `expires_at` (a *confirm* after expiry still expires it correctly) | `StockpilotHeartbeatStaleScheduler`, `StockpilotStaleReservedOrders` |

Nothing is lost in any of these cases: the Outbox is durable, the Inbox is keyed by `event_id` (duplicates are harmless), and expiry is idempotent.

## Steps

1. **Look at state.**
   ```bash
   $DC ps -a
   $DC logs --tail=100 worker relay scheduler
   ```
   Exit code 137 = killed (usually out of memory or `docker kill`); 1 = crashed — read the last traceback.
2. **Check dependencies first.** The processes exit or retry when Postgres or RabbitMQ is unavailable.
   ```bash
   $DC ps postgres rabbitmq
   curl -fsS http://localhost:8200/health/ready     # dev; schema_mismatch → run migrate
   ```
   A `503 schema_mismatch` means the DB revision differs from the code: `$DC run --rm migrate`, then restart the processes.
3. **Restart only what stopped** (never `down -v`):
   ```bash
   $DC up -d --wait worker relay scheduler
   ```
4. **Confirm recovery.**
   - Heartbeats return within one interval (`platform.heartbeats`, or the Grafana heartbeat panel).
   - Unpublished Outbox rows fall to 0:
     ```sql
     SELECT count(*), min(created_at) FROM platform.outbox WHERE published_at IS NULL;
     ```
   - Create or reserve a test order and check that its notification appears.
5. **Crash loop?** Do not keep restarting. Read the traceback. Typical causes: wrong password after a [secret rotation](secret-rotation.md) (role passwords must match the env), schema mismatch, RabbitMQ rejecting the connection (note: Celery remote control is intentionally disabled, see queue-outage.md). Roll back the release if it began right after a deploy ([deploy.md](deploy.md)).

## Killed mid-task (what to expect)

- **Worker killed after consuming, before the Inbox commit:** the message is redelivered; the Inbox insert makes the second run a no-op → one notification.
- **Worker killed after the Inbox commit:** nothing to redo.
- **Relay killed after publish, before `published_at` is set:** the row's lease expires (30 s) and the event is published again; the worker's Inbox deduplicates.
- **Scheduler killed:** only one scheduler runs at a time (advisory lock); the next start picks up where expiry left off.

These cut-points are covered by automated tests (`test_messaging_cutpoints.py`, `test_outbox_relay.py`, `test_scheduler_run.py`).

## After the incident

If `platform.failed_jobs` grew, replay deliberately (dry-run first) as described in [queue-outage.md](queue-outage.md). Do not delete Inbox or `failed_jobs` rows.
