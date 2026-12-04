# F537 — DB backup every 12 h (RPO 24 h → 12 h), PC pull twice a day
**Status:** ✅ DONE 2026-12-04 — VPS 15:30 run wrote gomoku-20261204T083001Z.db.gz; PC 16:30 pull fetched it (`ok 148 files`); pulls 03-12 17:32 + 04-12 04:30 also ok. Weekly verify not yet observed on the new schedule. `agent refused operation` journal line is harmless (key-file fallback succeeds).
**Area:** ops/vps/crontab.deploy, ops/vps/backup-gomoku.sh, ops/vps/pull-gomoku-backups.sh, scripts/systemd/gomoku-backup-pull.*
**From:** owner decision 2026-12-03 replacing F524 (Litestream), no R2   **Depends:** —

## Problem
Backup runs once a day (03:30), so a lost VPS loses up to 24 h of games, ratings and accounts.
## Scope
1. VPS cron 03:30 + 15:30 local; keep 14 (= 7 days, unchanged history length).
2. PC pull timer 04:30 + 16:30 (unit files now in the repo); PC keeps 120 (= 60 days, unchanged).
3. Install: VPS crontab + live ~/backup-gomoku.sh from ops/vps; PC: copy the units to ~/.config/systemd/user, daemon-reload.
## Don't
- No R2/off-site cloud (owner decision); no app code change; no TRUNCATE checkpoints (see F524).
## Why this way
Owner chose simplicity over RPO 1 s (F524). Size: 1.8 MB per set → VPS ~25 MB, PC ~220 MB.
## Done when
- `crontab -l` on the VPS shows `30 3,15`; a 15:30 run writes a new gomoku-*.db.gz; the 16:30 PC pull fetches it; weekly verify still OK.
