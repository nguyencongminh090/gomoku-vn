---
name: vps-production-topology
description: How gomoku-vn runs in production (VPS + pm2 + Cloudflare Tunnel), how updates, backups and rollback work, and the traps hit during the 2026-11-17 cutover.
domain: gomoku-vn
tags: vps,pm2,cloudflare-tunnel,deploy,rollback,backup,cors,pwa
apply_when: "Deploying or restarting production, changing VPS .env, moving/adding a hostname, restoring a backup, or debugging 502 / 'bad origin' on a play3cr domain."
sources: "2026-11-17 VPS cutover session (memory reference-vps-ssh), docs/todo/F411-legacy-host-redirect.md, SKILLS_TREE web-development/webops-release-rollback, docs/knowledge/db-backup-restore-retention.md"
last_reviewed: 2026-12-22
confidence: medium
---
# Production topology (workflow → skill `vps-deploy`)

```
browser ─► Cloudflare edge ─► tunnel GomokuVPS ─► cloudflared (VPS) ─► node :3000 (pm2 `gomoku`) ─► SQLite (WAL)
dev.play3cr.win ─► tunnel GomokuApp ─► cloudflared (PC) ─► node :3000 on the PC   (test only, stale DB)
```
- One Node process (single-threaded game loop, rooms **in RAM**), 2 vCPU / 2 GB. No nginx/certbot.
- v2 SPA (#599): built on the PC or by the Deploy workflow (#648), never on the box; without a build every page is 503 (`ops/vps/push-v2-dist.sh` → `client-v2/dist.incoming`, stamped with the commit), swapped in by
  `update-gomoku.sh` only when the stamp equals the deployed commit (previous build kept as `dist.prev`). It is always served at `/` (live in prod since 2026-12-10; #638 retired the `V2_ROOT` switch and `v2-switch.sh`, rollback = `git reset` + `dist.prev`); `X-V2-Build` response header = live build.
- #415 direct route (VN sockets; rebuilt on the 2026-12-17 box): CloudFront → Caddy :443 (wildcard cert by DNS-01, cloudflare module, apt-held) → node 127.0.0.1:3001 (socket.io only).
  ufw: SSH + 443 from CloudFront origin ranges only (`ufw-cloudfront-sync`, weekly cron). Origin host / CloudFront ID: agent memory only.
- Everything on the box is reproducible from `ops/vps/` (F530): `provision.sh`, `migrate.sh` (cutover), live script copies; README = runbook.
- Hostnames: `play3cr.win`, `play3cr.dpdns.org` (HTML → 302 to apex), `www` (edge 301 → apex) all on the VPS tunnel. Host/IDs live in agent memory, not here (public repo).
- Public repo: never commit origin IPs, origin hostnames or CloudFront IDs (`scripts/secret-scan.js` blocks them in the pre-commit hook). A grey-cloud record whose name was ever committed exposes the box.
- Real data exists only on the VPS. The PC copy is a snapshot; two writers = divergence (accounts, ratings, games).

## Update, backup, rollback
| Step | Mechanism | Note |
|---|---|---|
| update | `~/update-gomoku.sh [-y]` (source: `ops/vps/`) | backup → `git pull --ff-only` → `npm ci` if lockfile changed → `pm2 restart` → health check; stops and prints rollback on failure |
| restart cost | rooms/games lost, sockets dropped (clients reconnect, get ROOM_GONE). With `GRACEFUL_DRAIN=1` (F525) ongoing games are saved to `server/db/room-snapshot.json` on SIGTERM and restored at boot (TTL 120 s, clocks frozen across the gap); waiting rooms and tournament matches still close | ask before; no zero-downtime path on one process (webops-release-rollback: blue-green would need 2 instances + sticky rooms) |
| backup | cron 03:30 + 15:30 `sqlite3 .backup` + integrity_check + avatars/club-images tgz, keep 14 (RPO 12 h, #537); PC pulls twice a day via rsync to `/run/media/ngmint/Data/Backup/gomoku-vps-backups` (`~/.local/bin/pull-gomoku-backups.sh`, user timer 04:30 + 16:30, keeps 120). Continuous replication (Litestream) evaluated and dropped (F524) | follows `db-backup-restore-retention`; restore rehearsed 2026-12-03 (`scripts/verify-backup.js` 0.1 s + app booted on the restored copy, 200 in 0.45 s; F523), weekly PC check; VPS-side pm2 swap not rehearsed |
| monitoring | `/healthz` `/readyz` public; metrics JSON on `127.0.0.1:9464` (ssh + curl); PC timer `gomoku-uptime.timer` probes `https://play3cr.win/healthz` + pm2 restarts → ntfy (#526) | `observability-slo` |
| rollback | `git reset --hard <old>` + `npm ci` + `dist.prev` back to `dist` + restart (skill §5) | does not undo migrations → expand/contract (`data-schema-evolution`) |

## Traps (each hit once)
- **`CORS_ORIGIN` is read twice** (socket handshake `isAllowedOrigin`, `origin-guard`); a missing origin shows as "Socket handshake rejected: bad origin" while REST still works. Env is read at start → restart with `--update-env`.
- A polling `curl` to `/socket.io` returns 200 even with a bad origin; only a real websocket connect (with Origin + session cookie) proves it. Use `.claude/skills/vps-deploy/ws-check.js` (since #631 it passes on `AUTH_TICKET`: scripts get no ticket; a real connect needs a browser).
- Moving a hostname between tunnels: the old tunnel's ingress still had it → part of requests hit the PC cloudflared with no app → ~25 % 502 until the stale ingress line was removed.
- Installed PWAs are bound to their origin; users of the old domain are moved by `server/middleware/legacy-host-redirect.js` (F411): 302 for document navigations only, never `/api`, `/socket.io`, `/oauth-complete.html`.
- Different `JWT_SECRET` on the VPS → everyone re-logs once after a move. Never copy secrets without the user doing/approving it.
- Backup script once looked for avatars in `$APP/data` instead of `$APP/server/data` — a backup that "succeeds" can still omit data; check contents when paths change.
- `pkill -f <pattern>` kills the shell whose command line contains the pattern.
- pm2 started over ssh lives in that login scope and dies on SIGHUP at reboot, before the drain (#647): it must run under `pm2-deploy.service`.
- The provider network blocks QUIC (UDP): cloudflared must run with `TUNNEL_TRANSPORT_PROTOCOL=http2`, else `service install` times out and the token file is removed. `provision.sh` writes the drop-in (#647); no OLD box to copy from → `ops/vps/README.md` § Restore without OLD.
- The provider deleted the box at expiry (2026-12-17) with no final dump: renew early; the PC backup copy was the only restore source.

## Not covered / unknown
A real OS reboot since the #647 fix. Real ceiling beyond ~800 simulated players (the tunnel, not the server, failed in tests); game-end DB write load; reconnect storm; off-box copy other than the PC.
