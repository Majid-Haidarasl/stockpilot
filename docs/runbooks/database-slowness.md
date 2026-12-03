# Runbook — database slowness

Symptoms: p95 latency alert or user reports of slow pages, `StockpilotHttp5xxHigh`, timeouts on reserve/confirm, API `/health/ready` slow, many requests waiting.

Measured baseline (local prod-like, 15 virtual users): read p95 ≈ 39 ms, command p95 ≈ 54 ms, 0 % errors — see [final-evidence](../reports/final-evidence.md). Targets: reads < 300 ms, commands < 800 ms. If you are far above the baseline, **inspect plans, indexes, connections and lock time before adding caches or processes.**

`PSQL` below is a superuser shell for diagnostics (it bypasses RLS, so use it for *structure and timing*, not for browsing customer data):

```bash
PSQL="$DC exec postgres psql -U postgres -d stockpilot"     # production: use the superuser from /etc/stockpilot/.env
```

## 1. Is it the database, the app, or one request?

1. Grafana (observability profile) or Prometheus: `histogram_quantile(0.95, sum by (le, handler) (rate(stockpilot_http_request_duration_seconds_bucket[5m])))` — one handler or all?
2. Logs are JSON with `request_id`, `trace_id`, `tenant_id`: find a slow request id and follow it (`$DC logs api | grep <request_id>`).
3. `$DC stats --no-stream` — is Postgres or the API CPU/memory bound? Is the host out of RAM or disk?

## 2. What is Postgres doing right now?

```sql
-- active and waiting statements, longest first
SELECT pid, now() - query_start AS running, state, wait_event_type, wait_event,
       left(query, 120) AS query
FROM pg_stat_activity
WHERE datname = 'stockpilot' AND state <> 'idle'
ORDER BY running DESC;

-- connection count by role/state (watch for "idle in transaction")
SELECT usename, state, count(*) FROM pg_stat_activity
WHERE datname = 'stockpilot' GROUP BY 1, 2 ORDER BY 3 DESC;

-- who blocks whom
SELECT blocked.pid AS blocked, blocking.pid AS blocking,
       left(blocked.query, 80) AS blocked_query, left(blocking.query, 80) AS blocking_query
FROM pg_stat_activity blocked
JOIN LATERAL unnest(pg_blocking_pids(blocked.pid)) AS b(pid) ON true
JOIN pg_stat_activity blocking ON blocking.pid = b.pid;
```

- **Long lock chains** on stock rows → look for a stuck transaction (`idle in transaction`). Orders lock the order, then stock positions in a fixed order ([ADR-002](../architecture/decisions/ADR-002-order-inventory-transaction.md)), so deadlocks should not occur; if one is reported, record the two statements.
- Terminating a session is a last resort and only for a clearly stuck *idle in transaction* backend: `SELECT pg_terminate_backend(<pid>);` (the app retries/aborts cleanly; the transaction rolls back).
- **Too many connections** → check the API/relay/worker replicas and restart the offender; do not raise `max_connections` first.

## 3. A slow query

```sql
EXPLAIN (ANALYZE, BUFFERS) <the statement, with real parameters>;
```

Look for sequential scans on large tables, row estimates off by orders of magnitude, and sorts spilling to disk. Fix order: (1) a missing or unused index — add it as an **Alembic migration** (never by hand on the server); check the existing indexes in `backend/alembic/versions/` first; (2) stale statistics — `ANALYZE <table>;`; (3) a query shape problem in code.

Known hot paths and their indexes: Outbox claim uses the partial index `ix_outbox_claimable` (`created_at WHERE published_at IS NULL`, 0.24 ms); audit log uses `ix_audit_log_tenant_created`.

## 4. Table growth and vacuum

The Outbox and Inbox are **never purged** (retention ≥ 30 days), so they grow.

```sql
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze,
       pg_size_pretty(pg_total_relation_size(relid)) AS size
FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 10;
```

High `n_dead_tup` with an old `last_autovacuum` → run `VACUUM (ANALYZE) <table>;` during a quiet period. A growing *unpublished* Outbox is a relay problem, not a DB problem ([worker-stop.md](worker-stop.md)): the relay batches 50 events per claim and, after the Phase 6.5 fix, drains ≈ 2,400 events/min.

## 5. Disk and memory

`df -h` on the host and `docker system df` (read only — **do not** prune volumes). A full disk makes Postgres read-only and fails backups; free space by moving logs/old images, never by deleting volumes. Postgres memory settings (`shared_buffers`, `work_mem`) are defaults; change them only with evidence from steps 1–3.

## 6. After the fix

Re-check the latency query and the error alert; write down the cause, the evidence (plan before/after) and the migration or setting that fixed it. If the cause was a bad release, roll back first ([deploy.md](deploy.md)) and fix forward afterwards.
