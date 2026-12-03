# Runbook — wrong or missing data

Use when data is not what it should be: stock counters disagree with the ledger, orders or customers vanished or changed unexpectedly, a migration misbehaved, or a user can see another organization's data (treat that last one as a security incident — see the end).

**Principle:** stop the damage, keep the evidence, repair with the product's own audited operations, and use a restore only as a *source of truth to compare against*, never by overwriting the live database.

## 1. Contain

1. Note the time and what was noticed (order ids, tenant, symptoms).
2. If bad writes are still happening, stop the writer, not the data: `$DC stop api` (users see an outage; nothing is deleted). Background processes can keep running or be stopped with `$DC stop relay worker scheduler`.
3. **Do not**: `down -v`, delete volumes, purge Outbox/Inbox, `TRUNCATE`, or "fix" rows with ad-hoc `UPDATE`s before step 3.

## 2. Preserve evidence

1. Take a fresh backup now so the damaged state is recoverable for analysis: `$DC --profile backup run --rm backup` (see [backup-restore.md](backup-restore.md)). Confirm the new snapshot and the `backup` heartbeat.
2. Save the logs around the time (`$DC logs --since 2h api relay worker > incident-api.log`); logs are JSON with `request_id`, `tenant_id` and contain no secrets or passwords.
3. The **audit log** is the first witness: admin UI → گزارش ممیزی, or
   ```sql
   SELECT created_at, actor_user_id, action_type, entity_type, entity_id, payload_json
   FROM platform.audit_log
   WHERE tenant_id = '<tenant>' AND created_at > now() - interval '1 day'
   ORDER BY created_at;
   ```
   and the order timeline (`GET …/orders/{id}/timeline`).

## 3. Diagnose

**Stock balance (ledger vs counter).** Stock positions are a counter that must equal the sum of movements. Check it (read only):

```bash
$DC run --rm ops python -m stockpilot.bootstrap.ops balance-check                     # all tenants
$DC run --rm ops python -m stockpilot.bootstrap.ops balance-check --tenant-slug aftab  # one tenant
```

Output `balance-check positions=N mismatches=M` — `M` must be **0**. Mismatches are listed per position; none have been seen in tests, load runs or drills, so a non-zero result is a real defect: capture the output and the audit trail for those products before changing anything.

**Order state.** Orders only move along the lifecycle (draft → reserved → confirmed → shipped; cancel/expire release stock). A reserved order past `expires_at` still shown as reserved means the scheduler is down ([worker-stop.md](worker-stop.md)), not corruption.

**Migrations.** `curl /health/ready` returns `503 schema_mismatch` when the DB revision differs from the code. After a failed migration, do not hand-edit: fix forward with a new migration, or roll the release back and restore (step 4) if the migration damaged data. Alembic migrations in this repo are forward-only in production.

## 4. Compare with a backup (restore drill project)

Restore the latest snapshot into the **separate** `stockpilot-restore` project and query it side by side. This never touches live volumes.

```bash
cp env.restore.example env.restore            # once; set RESTIC_PASSWORD to the real repository password (not in Git)
RC="docker compose -p stockpilot-restore --env-file env.restore -f compose.yaml -f compose.restore.yaml"
$RC up -d --wait postgres
$RC run --rm ops python -m stockpilot.bootstrap.ops ensure-db-roles
$RC --profile backup run --rm restore         # latest snapshot (RESTIC_SNAPSHOT=<id> for another)
$RC run --rm migrate
$RC exec postgres psql -U postgres -d stockpilot  # read the pre-incident rows
```

(PowerShell hosts can use `infra/backup/restore-drill.ps1`, which does the same plus automated verification.) Stop with `$RC stop` when done — **never** `down -v`.

## 5. Repair

- **Wrong stock:** correct through the product — an inventory *adjustment* (`POST …/inventory/adjustments`, reason required) writes a movement, keeps the ledger consistent and is audited. Re-run `balance-check`.
- **Wrongly changed/deleted business rows:** re-create or patch through the API/UI when possible (audited). If it must be SQL, write it as a reviewed script, run it in the restore project first, then on live inside a transaction, and record it as an ops change (who, when, why, statement).
- **Notifications missing/duplicated:** [queue-outage.md](queue-outage.md) (replay is idempotent via the Inbox).
- **Whole database lost or unusable:** restore on a new project/host per [backup-restore.md](backup-restore.md), point the app at it, and accept the RPO (design goal 24 h; see [final-evidence](../reports/final-evidence.md)). Sessions are not restored from before the incident — users log in again; RabbitMQ starts empty and unpublished Outbox rows drain via the relay.

## 6. Close out

Restart what you stopped (`$DC up -d --wait`), run `balance-check` (expect 0), verify a sample order end to end, and write a short incident note: timeline, cause, evidence, repair, and the test or alert that would catch it next time.

## If another organization's data was visible

Treat as a security incident: stop the API, preserve logs and the audit trail, identify the route and role used, and reproduce it in a test running as the runtime role `stockpilot_app` (isolation relies on forced row-level security, [ADR-003](../architecture/decisions/ADR-003-tenant-isolation.md)). Rotate sessions by revoking them (see [secret-rotation.md](secret-rotation.md)) once the cause is understood.
