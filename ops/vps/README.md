# ops/vps — production VPS kit (F530)

Scripts that rebuild the production box and move it to a new VPS. Facts and traps: `docs/knowledge/vps-production-topology.md`;
day-to-day deploy: skill `vps-deploy`. **Public repo:** no IPs, tunnel/zone IDs, origin hostname, CloudFront ID or secrets here —
they live in agent memory (`reference-vps-ssh`) or with the user.

| File | Installed as | Notes |
|---|---|---|
| `provision.sh` | run once as root on a fresh Ubuntu 24.04 | idempotent; Node 22, pm2 7.1.2, cloudflared (not started), ufw, swap, TZ, unattended-upgrades, clone + `npm ci`, scripts + cron. `ENABLE_DIRECT=1 ZONE=… ORIGIN_HOST=…` adds the #415 Caddy route |
| `migrate.sh` | run on the PC | cutover OLD → NEW, see below |
| `update-gomoku.sh` | `~deploy/update-gomoku.sh` | = live copy, paths as env overrides; #599 v2 stamp guard + `dist.incoming` swap |
| `push-v2-dist.sh` | run on the PC | #599: builds the v2 SPA at the VPS upstream tip (`scripts/build-v2.js`, clean tree) and uploads `client-v2/dist.incoming` |
| `backup-gomoku.sh` | `~deploy/backup-gomoku.sh` | = live copy; avatars + club-images archives (#531) |
| `crontab.deploy` | deploy crontab | backup 03:30 + 15:30 local (TZ Asia/Ho_Chi_Minh), keep 14 = 7 days (#537) |
| `ecosystem.config.cjs` | `pm2 start ops/vps/ecosystem.config.cjs` | fork, 1 instance (rooms in RAM), 700M restart |
| `ufw-cloudfront-sync`, `cron.d-ufw-cloudfront-sync` | `/usr/local/sbin/`, `/etc/cron.d/` | #415: 443 only from CloudFront origin ranges |
| `Caddyfile.template` | `/etc/caddy/Caddyfile` | `__ZONE__`, `__ORIGIN_HOST__` filled by provision; token in `/etc/caddy/cf-token.env` (user) |
| `pull-gomoku-backups.sh` | PC `~/.local/bin/` + `scripts/systemd/gomoku-backup-pull.{service,timer}` (04:30, 16:30; keeps 120) | host from `~/.config/gomoku-vps.env` (`VPS_HOST=deploy@…`) |
| `gomoku-uptime-alert.sh` | PC `~/.local/bin/` + `scripts/systemd/gomoku-uptime.{service,timer}` (2 min) | #526 outside probe of `/healthz` + pm2 restarts over ssh → ntfy; `NTFY_TOPIC`, `VPS_HOST` in `~/.config/gomoku-vps.env` |
| `dryrun/run.sh <scratchdir>` | — | two Ubuntu containers, synthetic DB, provision ×2 + migrate `--no-switch` |

## Deploy from GitHub Actions (#648)
`.github/workflows/deploy.yml` runs `push-v2-dist.sh` + `update-gomoku.sh -y` for the `dev` tip. Owner setup, once:
1. PC: `ssh-keygen -t ed25519 -N '' -C github-actions-deploy -f ~/.ssh/gomoku-actions`; append the `.pub` line to `~deploy/.ssh/authorized_keys` with the prefix `restrict `.
2. GitHub → Settings → Environments → `production`: allow only branch `main`, add yourself as required reviewer.
3. Environment secrets: `VPS_SSH_KEY` (private key file), `VPS_HOST` (`deploy@…`), `VPS_KNOWN_HOSTS` (`ssh-keygen -F <ip>` on the PC, without the `#` line).
4. Actions → Deploy production → Run workflow → type `deploy`. Rollback stays by hand (`vps-deploy` §5).

The key gives a `deploy` shell on the VPS: keep it in the environment, not in repository secrets. Revoke = delete its `authorized_keys` line.

## Moving to a new VPS (announced window, no players)
1. New box: `scp ops/vps/provision.sh root@NEW: && ssh root@NEW 'ENABLE_DIRECT=1 ZONE=… ORIGIN_HOST=… bash provision.sh'`.
2. User: copy `.env` (chmod 600) to `~deploy/gomoku-vn/.env`, `/etc/caddy/cf-token.env`, `passwd deploy`; rerun provision to start Caddy (cert via DNS-01, no traffic needed).
3. Same code on both (`git -C ~/gomoku-vn rev-parse HEAD`), then `ops/vps/migrate.sh deploy@OLD deploy@NEW`:
   preflight (same code/node, `.env` key hashes equal: JWT_SECRET, GOOGLE_*, DIRECT_EDGE_SECRET, origins) → stop OLD app →
   final `.backup` + integrity + whole `server/data` tgz → copy via PC + sha256 → `verify-backup.js` → restore (old `-wal/-shm` moved aside)
   → start NEW, GET / 200 → stop+disable OLD cloudflared/caddy → user types the tunnel token on NEW → `pm2 delete` on OLD.
4. By hand: repoint the grey-cloud origin DNS record to NEW; verify per `vps-deploy` §3; set `VPS_HOST` in `~/.config/gomoku-vps.env`.
5. OLD stays stopped, data untouched, for rollback (printed at the end).

## Dry-run 2026-12-03 (containers, synthetic 5-user DB)
provision both in parallel 104 s, rerun 5 s (idempotent); migrate `--no-switch` 7 s total, **app downtime 3 s** (OLD stop → NEW 200).
Prod DB is 4.9 MB + 0.5 MB `server/data`, so copy adds seconds; the real cutover adds the tunnel switch (token typing, ~1-2 min)
and origin DNS. Not exercised in containers: ufw, swap, systemd units (pm2 startup, cloudflared, caddy), Caddy DNS-01, step 6.
