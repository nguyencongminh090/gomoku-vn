# F647 — VPS kit follow-ups after the 2026-12-17 rebuild
**Status:** OPEN
**Area:** `ops/vps/`, `docs/knowledge/vps-production-topology.md`, the VPS
**From:** old box expired and was deleted 2026-12-17; restored from backup   **Depends:** —

## Problem
The kit assumed the old box is reachable and that cloudflared can use QUIC. Neither held.

## Scope
1. `provision.sh`: add a cloudflared systemd drop-in `TUNNEL_TRANSPORT_PROTOCOL=http2` (set by hand on the box today).
2. `ops/vps/README.md`: restore-from-PC-backup path without OLD (`migrate.sh` needs SSH to OLD).
3. Rebuild the #415 direct route on the new box: Caddy, CF token, `DIRECT_*`, `ufw-cloudfront-sync`. The old origin name is public and its DNS record is deleted: use a new random name kept in `.agents/local/vps.md`, and point the CloudFront origin at it.
4. Check graceful drain across an OS reboot: the 2026-12-17 reboot left no `[Drain]` line or snapshot (`pm2 kill` on unit stop); only `pm2 restart` is known to drain.

## Don't
- Don't put IPs, tunnel IDs or secrets in the repo.

## Traps
- Without http2 `cloudflared service install` times out and the token file is gone afterwards.
- First v2 deploy on a new box: `push-v2-dist.sh`, then `update-gomoku.sh` (swaps the build), then `pm2 start`.

## Why this way
Recorded only; the site runs through the tunnel without these.

## Done when
- A fresh box comes up from the docs alone; direct sockets work again for VN users.
