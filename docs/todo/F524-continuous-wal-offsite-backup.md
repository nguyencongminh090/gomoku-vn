# F524 — Continuous off-site WAL replication (Litestream-style)
**Status:** ✅ CLOSED 2026-12-03 — evaluated, not adopted: owner chose a 12 h cron backup (#537), no R2. Kept: admin.js VACUUM INTO fix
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
- A second process holding the DB must not run `wal_checkpoint(TRUNCATE)` fights with the app. Measured: TRUNCATE waits 5 s behind Litestream's read lock (busy=1) and stalls app writes ~4.9 s. `VACUUM` ran fine live (12 ms, restore matched) — keep it for quiet hours anyway.
## Why this way
Seconds-level RPO for ~zero code change. Rejected: Postgres/replicas (overkill at 4.8 MB).
## Done when
- Replica lag measured < 10 s; point-in-time restore drill passes `integrity_check`.
## Result so far (2026-12-03, Litestream 0.5.18, sha256-pinned)
- Local drill (throwaway script, not committed; app pragmas, 1-5 rows/200 ms, file replica): lag p50 0-0.4 s, max 0.4-0.8 s; WAL ≤ 4.2 MB;
  hourly PASSIVE busy=0; final restore = source rows, integrity ok; PITR restore stops before the mark. Prod copy (117 users / 2952 games)
  restored from the replica → verify-backup OK in 147 ms.
- PITR restore over the DB + replicate again on the same path (file replica): "detected database behind replica", later restore = pre-mark + new rows.
- Container dry-run (ops/vps/dryrun) green: step 14 downloads, sha256-checks, installs; config parses. Unit not yet run under real systemd.
- Fix: admin.js TRUNCATE+copy → `VACUUM INTO` (fix-log 2026-12-03 17:07). App pragmas unchanged (measured, no need).
- Decision (owner, 2026-12-03): Litestream worth it only with a replicator alert; at 117 users / 5 MB, deploys and admin
  commands already take a pre-op backup, so the extra daemon, binary pin, R2 secret and two-writer trap were not worth
  RPO 1 s. Replaced by #537 (backup every 12 h, PC pull twice a day). Litestream files removed before commit.
