# Runbooks

Operational guides for the single-server deployment. Commands use `DC` as shorthand for the Compose invocation of your environment:

```bash
DC="docker compose -f compose.yaml -f compose.dev.yaml"                                        # development
DC="docker compose -f compose.yaml -f compose.prod.yaml --env-file /etc/stockpilot/.env"       # production host
```

(Prefix with `sudo` on Fedora if your user is not in the `docker` group. PowerShell users: define `$DC` the same way.)

## Hard rules for every runbook

- **Never** `docker compose down -v`. **Never** delete volumes (`postgres_data`, `stockpilot_media`, `rabbitmq_data`, restic and restore volumes).
- **No** Outbox or Inbox purge, and do not casually delete `failed_jobs` rows. Retention ≥ 30 days.
- Never restore a backup onto the live project; restore into `-p stockpilot-restore`.
- Never put real secrets in Git, tickets or chat. Secrets live in `/etc/stockpilot/.env` (mode 600) or gitignored files.
- Do not publish `8001`, `15692`, `5432`, `5672`, `15672`, `9090`, `9093`, `9108`.

## Index

| Situation | Runbook |
|---|---|
| Ship a release, first-time server setup, rollback | [deploy.md](deploy.md) |
| Backup, restic, restore drill | [backup-restore.md](backup-restore.md) |
| Notifications late, RabbitMQ down, Relay/Worker unhealthy, failed jobs | [queue-outage.md](queue-outage.md) |
| A worker (or relay, scheduler) container stopped or is crash-looping | [worker-stop.md](worker-stop.md) |
| API or pages slow, timeouts, high latency alerts | [database-slowness.md](database-slowness.md) |
| Wrong or missing data, stock balance mismatch, bad migration | [data-corruption.md](data-corruption.md) |
| Rotate a password, key or client secret (or one leaked) | [secret-rotation.md](secret-rotation.md) |

## Alerts → runbook

| Alert (`infra/prometheus/alerts.yml`) | Start here |
|---|---|
| `StockpilotOutboxLagHigh` (oldest unpublished > 60 s for 2 m) | [queue-outage.md](queue-outage.md), then [worker-stop.md](worker-stop.md) (relay) |
| `StockpilotHeartbeatStale{Scheduler,Relay,Worker}` | [worker-stop.md](worker-stop.md) |
| `StockpilotFailedJobsGrowing` | [queue-outage.md](queue-outage.md) § failed_jobs |
| `StockpilotQueueDepthHigh` | [worker-stop.md](worker-stop.md), [queue-outage.md](queue-outage.md) |
| `StockpilotHttp5xxHigh` | [database-slowness.md](database-slowness.md), then [deploy.md](deploy.md) (rollback) |
| `StockpilotStaleReservedOrders` | [worker-stop.md](worker-stop.md) (scheduler) |
| `StockpilotBackupStale` | [backup-restore.md](backup-restore.md) § If backup fails |
