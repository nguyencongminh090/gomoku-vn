# F647 — VPS kit follow-ups after the 2026-12-17 rebuild
**Status:** OPEN
**Area:** `ops/vps/`, `docs/knowledge/vps-production-topology.md`, the VPS
**From:** old box expired and was deleted 2026-12-17; restored from backup   **Depends:** —

## Problem
The kit assumed the old box is reachable and that cloudflared can use QUIC. Neither held.

## Scope
1. `provision.sh`: add a cloudflared systemd drop-in `TUNNEL_TRANSPORT_PROTOCOL=http2` (set by hand on the box today).
2. `ops/vps/README.md`: restore-from-PC-backup path without OLD (`migrate.sh` needs SSH to OLD).
3. ✅ 2026-12-17 #415 direct route rebuilt and verified on a new random origin name (kept in `.agents/local/vps.md`); old record deleted. `DIRECT_SOCKET_EDGE=cloudfront` with Caddy in front; CF token + edge secret typed by the user.
4. Check graceful drain across an OS reboot: the 2026-12-17 reboot left no `[Drain]` line or snapshot (`pm2 kill` on unit stop); only `pm2 restart` is known to drain.

## Don't
- Don't put IPs, tunnel IDs or secrets in the repo.

## Traps
- Without http2 `cloudflared service install` times out and the token file is gone afterwards.
- First v2 deploy on a new box: `push-v2-dist.sh`, then `update-gomoku.sh` (swaps the build), then `pm2 start`.
- Don't run the whole `provision.sh` with `ENABLE_DIRECT=1` on a live box: step 11 runs `git pull` + `npm ci` under the running app. Run the step-10 block alone.

## Why this way
Recorded only; the site runs through the tunnel without these.

## Done when
- A fresh box comes up from the docs alone.
