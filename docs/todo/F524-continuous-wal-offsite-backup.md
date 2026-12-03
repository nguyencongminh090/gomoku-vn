# F524 — Continuous off-site WAL replication (Litestream-style)
**Status:** OPEN
**Area:** VPS (pm2/systemd sidecar), `.env`, docs/knowledge/vps-production-topology.md
**From:** BigTech summary 2026-12-03   **Depends:** F523 (verify before trusting it)

## Problem
RPO = gap between cron backups. After F521 the code rollback is gone, so DB loss since the last backup is unrecoverable.
## Scope
1. Evaluate Litestream (or equivalent) against better-sqlite3 + WAL + 64 MB cache; confirm no checkpoint starvation.
2. Target: R2/S3 bucket (credentials entered by the owner only); retention policy.
3. Sidecar process on the VPS; restore drill from the replica (reuse F523 script).
## Don't
- No secrets in repo or logs; don't change DB journal mode/pragmas without measuring; don't deploy during play hours.
## Traps
- A second process holding the DB must not run `wal_checkpoint(TRUNCATE)` fights with the app; `VACUUM` needs the replicator paused.
## Why this way
Seconds-level RPO for ~zero code change. Rejected: Postgres/replicas (overkill at 4.8 MB).
## Done when
- Replica lag measured < 10 s; point-in-time restore drill passes `integrity_check`.
