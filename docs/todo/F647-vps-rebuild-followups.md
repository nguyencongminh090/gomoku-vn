# F647 — VPS kit follow-ups after the 2026-12-17 rebuild
**Status:** OPEN
**Area:** `ops/vps/`, `docs/knowledge/vps-production-topology.md`, the VPS
**From:** old box expired and was deleted 2026-12-17; restored from backup   **Depends:** —

## Problem
The kit assumed the old box is reachable and that cloudflared can use QUIC. Neither held.

## Scope
1. ✅ 2026-12-17 `provision.sh`: add a cloudflared systemd drop-in `TUNNEL_TRANSPORT_PROTOCOL=http2` (set by hand on the box today).
2. ✅ 2026-12-17 `ops/vps/README.md`: restore-from-PC-backup path without OLD (`migrate.sh` needs SSH to OLD).
3. ✅ 2026-12-17 #415 direct route rebuilt and verified on a new random origin name (kept in `.agents/local/vps.md`); old record deleted. `DIRECT_SOCKET_EDGE=cloudfront` with Caddy in front; CF token + edge secret typed by the user.
4. Graceful drain across an OS reboot. **Cause found 2026-12-17** (journal + pm2.log): pm2 had been started from an SSH session during the restore and `pm2-deploy.service` had not run in that boot, so the reboot stopped that session scope with SIGTERM + SIGHUP (`SendSIGHUP=yes`). The server handles only SIGTERM/SIGINT: Node died on SIGHUP before the drain ran. The `pm2 kill` stop path was not involved.
   The unit owns pm2 since that reboot, so the next one should drain (untested). **Built 2026-12-17** (`fix/drain-sighup-647`, on prod by 2026-12-22): SIGHUP drains like SIGTERM/SIGINT; restore step 7 and `migrate.sh` step 5 restart pm2 from `pm2-deploy.service`. ✅ 2026-12-22 `systemctl restart pm2-deploy` on prod: `[Drain] 1 ongoing game(s) saved`, `restored 1/1`, exit via SIGINT, app back in the unit, GET 200, ws-check PASS. Still untested: a real reboot (the SIGHUP path), the migrate hand-over on a real box.
5. ✅ 2026-12-22 `ENABLE_DIRECT=1` with `provision.sh` copied alone failed: the direct route needed `ops/vps` files before the clone. Now step 10 = clone, step 11 = direct route.
6. ✅ 2026-12-22 `migrate.sh` aborted with OLD stopped: NEW had no `client-v2/dist` (503). Preflight now copies OLD's live build to NEW and checks its stamp.

## Don't
- Don't put IPs, tunnel IDs or secrets in the repo.

## Traps
- Without http2 `cloudflared service install` times out and the token file is gone afterwards.
- First v2 deploy on a new box: `push-v2-dist.sh`, then `update-gomoku.sh` (swaps the build), then `pm2 start`, then restart pm2 from its unit (README restore step 7).
- Don't run the whole `provision.sh` with `ENABLE_DIRECT=1` on a live box: step 10 runs `git pull` + `npm ci` under the running app. Run the step-11 block alone.

## Why this way
Recorded only; the site runs through the tunnel without these.

## Done when
- A fresh box comes up from the docs alone.
