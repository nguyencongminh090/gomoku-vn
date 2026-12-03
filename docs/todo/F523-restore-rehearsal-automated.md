# F523 — Restore rehearsal + automated backup verification
**Status:** OPEN
**Area:** scripts/ (new verify script), VPS ~/backup-gomoku.sh, docs/knowledge/db-backup-restore-retention.md
**From:** BigTech summary 2026-12-03; known gap in F521 ("restore rehearsal never run")   **Depends:** —

## Problem
Backups exist (cron + PC rsync pull) but no restore was ever tried. After F521 contract, a DB restore is the only rollback.
## Scope
1. Script: gunzip newest backup into a temp dir, `PRAGMA integrity_check`, `foreign_key_check`, compare row counts (users, games, game_moves) and decode every `game_moves` BLOB.
2. Run it once by hand on the PC copy in `~/gomoku-vps-backups/`; record the result + elapsed time (= measured RTO) here.
3. Run weekly (cron on the PC, after the rsync pull); exit non-zero + log line on failure.
## Don't
- Never restore over the live DB; never print DB contents; delete the temp copy (`shred`) after the run.
## Why this way
An untested backup is not a backup. Notes: docs/knowledge/db-backup-restore-retention.md.
## Done when
- One manual rehearsal logged with timings; weekly job exists and fails loudly on a corrupt file (tested with a deliberately truncated copy).
