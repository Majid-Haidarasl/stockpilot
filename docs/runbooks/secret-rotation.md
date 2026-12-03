# Runbook — secret rotation

Referenced by [ADR-011](../architecture/decisions/ADR-011-admin-member-management.md). Use it for scheduled rotation (suggest: every 6–12 months) or immediately after a suspected leak.

**Rules:** new values are generated on the server and written only to `/etc/stockpilot/.env` (mode 600) or a gitignored file; never into Git, a ticket, a chat message, or a command line that lands in shell history (read prompts or use `umask 077` + an editor). Do not print passwords in logs. A secret that ever appeared in Git history is considered leaked — rotate it and tell the owner; Gitleaks runs in CI and locally to catch it earlier.

Generate values with: `openssl rand -base64 32` (passwords) and `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` (encryption key).

## Inventory

| Secret | Where it is set | Used by | Impact of rotating |
|---|---|---|---|
| `POSTGRES_SUPERUSER_PASSWORD` | `.env`; set at first DB init | `ops` (ensure-db-roles), restore drill | none for the app; ops/backup tooling must use the new value |
| `STOCKPILOT_MIGRATOR_PASSWORD` | `.env` | `migrate`, `ops` | migrations/ops fail until DB role and env agree |
| `STOCKPILOT_APP_PASSWORD` | `.env` | api, worker, scheduler | **API/worker lose DB access** until role and env agree |
| `STOCKPILOT_RELAY_PASSWORD` | `.env` | relay | relay stops until aligned |
| `STOCKPILOT_METRICS_PASSWORD` | `.env` | ops-exporter | metrics stop until aligned |
| `STOCKPILOT_BACKUP_PASSWORD` | `.env` | backup job | backups fail until aligned |
| `KEYCLOAK_DB_PASSWORD` | `.env` | Keycloak → its database | login down until aligned |
| `RABBITMQ_DEFAULT_PASS` | `.env` | broker, relay, worker | brief queue interruption |
| `KEYCLOAK_ADMIN_PASSWORD` | `.env` | Keycloak admin console / bootstrap | none for users |
| `STOCKPILOT_OIDC_CLIENT_SECRET` | `.env` **and** Keycloak client `stockpilot` | API login callback | **login fails if the two differ** |
| `STOCKPILOT_KEYCLOAK_ADMIN_CLIENT_SECRET` (or file `.secrets/keycloak_user_admin_client_secret`) | env/file **and** Keycloak client `stockpilot-user-admin` | member create / password reset ([ADR-011](../architecture/decisions/ADR-011-admin-member-management.md)) | member admin returns `502 KEYCLOAK_ERROR` if they differ |
| `STOCKPILOT_TOKEN_ENCRYPTION_KEY` | `.env` | encrypts stored OIDC refresh/id tokens in `access.sessions` | stored tokens become undecryptable; the app currently never decrypts them, so users are not affected — still revoke sessions (below) |
| `GRAFANA_ADMIN_PASSWORD` | `.env` | Grafana | none for users |
| `RESTIC_PASSWORD` | host env + off-server custody copy | backup, restore | **cannot be changed in place** — see below |
| Keycloak realm file | `/etc/stockpilot/keycloak-realm.json` | import at first start | contains the client secrets; keep out of Git |

Demo values (`Passw0rd!`, `*_dev_change_me`, the `.env.example` defaults) are for local development only and must never be used on a real host.

## Before you start

1. Schedule a short window; announce it. Active sessions will be revoked at the end.
2. Take a backup first and confirm a fresh snapshot: [backup-restore.md](backup-restore.md).
3. Keep the old `.env` as `/etc/stockpilot/.env.prev` (mode 600) until verification finishes, then securely remove it.

## A. Database role passwords (app, migrator, relay, metrics, backup)

1. Edit the new values into `/etc/stockpilot/.env`.
2. Apply to Postgres:
   - **relay, metrics, backup** roles are managed by the tool (it runs `ALTER ROLE … PASSWORD`, never prints it):
     ```bash
     $DC run --rm ops python -m stockpilot.bootstrap.ops ensure-db-roles
     ```
   - **app, migrator, keycloak** roles were created by the Postgres init scripts. Change them with an interactive prompt so the value stays out of history:
     ```bash
     $DC exec postgres psql -U postgres -c '\password stockpilot_app'
     $DC exec postgres psql -U postgres -c '\password stockpilot_migrator'
     $DC exec postgres psql -U postgres -c '\password keycloak'
     ```
3. Restart consumers so they reconnect with the new env: `$DC up -d --force-recreate api relay worker scheduler keycloak` (and `ops-exporter`/`backup-scheduler` if enabled). Do **not** use `down -v`.
4. Verify: `curl -fsS …/health/ready`, a login, an order reserve, relay/worker logs without auth errors, the next backup heartbeat.

## B. OIDC client secret

1. In Keycloak (admin console → Clients → `stockpilot` → Credentials) regenerate the secret, **or** set a value you generated.
2. Put the same value in `STOCKPILOT_OIDC_CLIENT_SECRET` in `.env`, update the realm file copy, and recreate the API: `$DC up -d --force-recreate api`.
3. Verify with a fresh login (there is a short window between steps 1 and 2 where new logins fail — do it in the maintenance window).

## C. Keycloak service-account secret for member administration

1. Keycloak → Clients → `stockpilot-user-admin` → Credentials → regenerate.
2. Write the new value to `.secrets/keycloak_user_admin_client_secret` (file mode 600, gitignored) or `STOCKPILOT_KEYCLOAK_ADMIN_CLIENT_SECRET`.
3. `$DC up -d --force-recreate api`.
4. Verify: as an admin create and then deactivate a test member in the UI (no `KEYCLOAK_ERROR`).

## D. Token encryption key

1. Generate a Fernet key, set `STOCKPILOT_TOKEN_ENCRYPTION_KEY`, recreate `api`.
2. Revoke sessions so no session keeps tokens encrypted with the old key (see "Revoking sessions").

## E. RabbitMQ, Keycloak admin, Grafana

Change the value in `.env`, recreate the service (`$DC up -d --force-recreate rabbitmq relay worker` / `keycloak` / `grafana`), and verify by publishing a test event (reserve an order → notification appears) or logging into the console. For RabbitMQ the data volume keeps the old user until the container re-applies defaults; if the broker refuses the new credentials, create/alter the user with `rabbitmqctl change_password` rather than deleting the volume.

## F. restic repository password

The restic password cannot be changed in place without re-keying the repository. Add a new key and remove the old one only after verifying a restore:

Run restic (0.17 or newer) with `RESTIC_REPOSITORY` and the *current* `RESTIC_PASSWORD` set, for example from the backup image:

```bash
restic key add        # prompts for the new password
restic key list
# verify: restore the latest snapshot into stockpilot-restore with the NEW password
restic key remove <old-key-id>
```

Update the off-server custody copy **first**; a repository whose only password is lost is unrecoverable.

## Revoking sessions (after any suspected leak)

Sessions live in `access.sessions` (cookie stored as SHA-256 hash). Password reset, role change and deactivation already revoke that user's sessions. To force everyone to log in again, revoke all active sessions in one statement (this does not delete audit history):

```sql
UPDATE access.sessions SET revoked_at = now() WHERE revoked_at IS NULL;
```

Run it as the migrator or superuser role, inside a transaction (`BEGIN; … COMMIT;`), and record who ran it and why. The login callback and the idle/absolute timeouts treat a revoked session as logged out.

## After rotation

1. Verify: login, reserve/confirm an order, notification delivered, member creation, backup run, Grafana up.
2. Destroy `/etc/stockpilot/.env.prev` and any temporary files; confirm nothing was left in shell history or logs.
3. Update the off-server custody copy of the secrets.
4. Note date, scope and owner in the ops log. Never record the secrets themselves.
