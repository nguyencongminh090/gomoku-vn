# F523 — Restore rehearsal + automated backup verification
**Status:** ✅ DONE 2026-12-03 — script + rehearsal (95 ms) + weekly user timer gomoku-backup-verify.timer (Sun 05:00) installed, first systemd run OK
**Area:** scripts/ (new verify script), VPS ~/backup-gomoku.sh, docs/knowledge/db-backup-restore-retention.md
**From:** BigTech summary 2026-12-03; known gap in F521 ("restore rehearsal never run")   **Depends:** —

## Problem
Backups exist (cron + PC rsync pull) but no restore was ever tried. After F521 contract, a DB restore is the only rollback.
## Scope
1. Script: gunzip newest backup into a temp dir, `PRAGMA integrity_check`, `foreign_key_check`, compare row counts (users, games, game_moves) and decode every `game_moves` BLOB.
2. Run it once by hand on the PC copy in `/run/media/ngmint/Data/Backup/gomoku-vps-backups/` (moved off the root disk 2026-12-03; pull script + verify refuse to run if Data is unmounted); record the result + elapsed time (= measured RTO) here.
3. Run weekly (cron on the PC, after the rsync pull); exit non-zero + log line on failure.
## Don't
- Never restore over the live DB; never print DB contents; delete the temp copy (`shred`) after the run.
## Why this way
An untested backup is not a backup. Notes: docs/knowledge/db-backup-restore-retention.md.
## Done when
- One manual rehearsal logged with timings; weekly job exists and fails loudly on a corrupt file (tested with a deliberately truncated copy).
## Result (2026-12-03, branch feature/restore-rehearsal)
- `scripts/verify-backup.js [file|dir]`: gunzip → mkdtemp 0700, integrity_check, foreign_key_check, counts vs `verify-state.json` (fail on >5% drop), decode all BLOBs; shred; 1 line → `<dir>/verify.log`; exit 0/1/2.
- Manual rehearsal on gomoku-20261202T203001Z.db.gz: OK users=116 games=2910 game_moves=2910 moves=91589; restore 47 ms, integrity 11 ms, fk 4 ms, decode 11 ms, total 109 ms (0.18 s wall) = measured RTO of the data step.
- Truncated .gz (700 KB of 1.3 MB) → FAIL exit 1 "unexpected end of file". Kept tests: server/tests/verify-backup.test.js (truncated gz, truncated DB in valid gz, bad BLOB, count drop).
- Weekly job: scripts/systemd/gomoku-backup-verify.{service,timer} (Sun 05:00, after 04:30 pull). Install: `cp scripts/systemd/gomoku-backup-verify.* ~/.config/systemd/user/ && systemctl --user daemon-reload && systemctl --user enable --now gomoku-backup-verify.timer` (installed by user 2026-12-03; first run via systemd OK on gomoku-20261203T031434Z: users=117 games=2915).
- Full-app rehearsal 2026-12-03 on the pre-deploy backup gomoku-20261203T044608Z (users=117 games=2932): gunzip 18 ms, app start on the restored file (`GOMOKU_DB_PATH`, :3102, startup migrations/backfill ran clean) → GET / 200 in 443 ms; `/`, `/api/auth/guest`, `/api/rankings`, `/api/games/<id>` (replay, 18 moves decoded) all 200; 0 error lines; copy shredded. Restore RTO ≈ 0.5 s + transfer + pm2 restart.
- Still not rehearsed on the VPS itself (pm2 stop, swap file, drop -wal/-shm, start) — needs a maintenance window; covered by #530 migrate dry-run.
