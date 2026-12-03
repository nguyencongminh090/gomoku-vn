# F530 — VPS migration kit (provision + backup + cutover scripts for a new VPS)
**Status:** OPEN (no new VPS yet; user switching to a 3-year plan)
**Area:** new `ops/vps/` (scripts versioned in repo), VPS `~/update-gomoku.sh` + `~/backup-gomoku.sh` (today only on the VPS), `~/.local/bin/pull-gomoku-backups.sh`, docs/knowledge/vps-production-topology.md, skill `vps-deploy`
**From:** user 2026-12-03 (handoff while prod had players online)   **Depends:** F523 (verify-backup.js), relates F524, F525

## Problem
The current VPS was set up by hand on 2026-11-17; its scripts (update, backup, cron, cloudflared, pm2, ufw) live only on that box. Moving to a new VPS means redoing it from memory, with real-DB risk and downtime.
## Scope
1. Pull the live VPS scripts into the repo (`ops/vps/`), secrets/IDs excluded: `update-gomoku.sh`, `backup-gomoku.sh`, crontab line, pm2 ecosystem/startup, cloudflared config shape, ufw rules.
2. `provision.sh` (idempotent, run on a fresh Ubuntu as root once → `deploy` user): Node LTS pinned to prod version, sqlite3, pm2 + startup, cloudflared, ufw (SSH only), swap, timezone, unattended-upgrades, clone repo, `npm ci`, install backup cron.
3. `migrate.sh` cutover runbook-as-script: freeze old (pm2 stop) → final `sqlite3 .backup` + avatars/club-images tgz → copy to new → `verify-backup.js` on the new box → start → ws-check → move the tunnel/hostnames → keep old stopped (not wiped) N days for rollback.
4. Make the backup host a parameter (`VPS_HOST` env/arg) in pull + update scripts instead of a hard-coded IP.
5. Dry-run the whole kit against a throwaway target (local VM/container), measure downtime.
## Don't
- No secrets, IPs, tunnel IDs in the repo (public); `.env` is copied by the user, not by a script.
- Never touch prod while players are online; cutover only in an announced window.
- Two writers never: old app stays stopped after the final backup (divergence trap in topology note).
## Traps
- Moving hostnames between tunnels: remove the old ingress line or ~25 % 502 (topology note).
- `JWT_SECRET` must be copied as-is, or everyone re-logs.
- Avatars live in `$APP/server/data`, not `$APP/data`; verify archive contents.
- Restart drops in-RAM rooms (F525 graceful drain not done yet).
## Why this way
Scripts in git + one dry-run make the move repeatable and reviewable; the hand setup is the single point of knowledge today.
## Done when
- `ops/vps/` holds provision/backup/update/migrate scripts with no secrets (F529 scan clean); dry-run log with measured downtime recorded here; `vps-deploy` skill points at them.
