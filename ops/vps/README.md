# ops/vps — production VPS kit (F530)

Scripts that rebuild the production box and move it to a new VPS. Facts and traps: `docs/knowledge/vps-production-topology.md`;
day-to-day deploy: skill `vps-deploy`. **Public repo:** no IPs, tunnel/zone IDs, origin hostname, CloudFront ID or secrets here —
they live in agent memory (`reference-vps-ssh`) or with the user.

| File | Installed as | Notes |
|---|---|---|
| `provision.sh` | run once as root on a fresh Ubuntu 24.04 | idempotent; Node 22, pm2 7.1.2, cloudflared (not started) with its http2 drop-in (#647), ufw, swap, TZ, unattended-upgrades, clone + `npm ci`, scripts + cron. `ENABLE_DIRECT=1 ZONE=… ORIGIN_HOST=…` adds the #415 Caddy route |
| `migrate.sh` | run on the PC | cutover OLD → NEW, see below (no OLD left → "Restore without OLD") |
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
2. GitHub → Settings → Environments → `production`: allow only branch `main`. No required reviewer (owner's choice, 2026-12-21): starting the workflow is the go, so start it only when the owner says deploy.
3. Environment secrets: `VPS_SSH_KEY` (private key file), `VPS_HOST` (`deploy@…`), `VPS_KNOWN_HOSTS` (`ssh-keygen -F <ip>` on the PC, without the `#` line).
4. Actions → Deploy production → Run workflow → type `deploy`. Rollback stays by hand (`vps-deploy` §5).

The key gives a `deploy` shell on the VPS: keep it in the environment, not in repository secrets. Revoke = delete its `authorized_keys` line.

## Moving to a new VPS (announced window, no players)
1. New box: `scp ops/vps/provision.sh root@NEW: && ssh root@NEW 'ENABLE_DIRECT=1 ZONE=… ORIGIN_HOST=… bash provision.sh'`.
2. User: copy `.env` (chmod 600) to `~deploy/gomoku-vn/.env`, `/etc/caddy/cf-token.env`, `passwd deploy`; rerun provision to start Caddy (cert via DNS-01, no traffic needed).
3. Same code on both (`git -C ~/gomoku-vn rev-parse HEAD`), then `ops/vps/migrate.sh deploy@OLD deploy@NEW`:
   preflight (same code/node, `.env` key hashes equal: JWT_SECRET, GOOGLE_*, DIRECT_EDGE_SECRET, origins; OLD's live
   `client-v2/dist` copied to NEW and its `BUILD_COMMIT` checked on both, #647: no build or push needed) → stop OLD app →
   final `.backup` + integrity + whole `server/data` tgz → copy via PC + sha256 → `verify-backup.js` → restore (old `-wal/-shm` moved aside)
   → start NEW, restart it from `pm2-deploy.service` (#647, why: "Restore without OLD" step 7; needs root SSH to NEW,
   checked in preflight), GET / 200 → stop+disable OLD cloudflared/caddy → user types the tunnel token on NEW → `pm2 delete` on OLD.
   "code differs" with NEW ahead (the branch moved after OLD's last deploy, and provision pulls the tip): on NEW
   `cd ~/gomoku-vn && git reset --hard <OLD sha> && npm ci --omit=dev`, or deploy OLD to the tip first.
   `migrate.sh` does not copy the engine build (`server/engine-files`, not in git): do step 5 of "Restore without OLD" too.
4. By hand: repoint the grey-cloud origin DNS record to NEW; verify per `vps-deploy` §3; set `VPS_HOST` in `~/.config/gomoku-vps.env`.
5. OLD stays stopped, data untouched, for rollback (printed at the end).

## Restore without OLD (box gone)
`migrate.sh` needs SSH to OLD. Use this instead when OLD was deleted or is **confirmed stopped**. If OLD is only
unreachable, its tunnel connector may still be up: check that tunnel `GomokuVPS` shows no connector (Cloudflare
dashboard), otherwise step 9 gives two boxes, two databases, split traffic.
**Data loss:** everything after the newest backup the PC pulled (VPS 03:30/15:30, PC pull 04:30/16:30: up to ~13 h,
more if a pull was missed). `NEW` = the new box's address. Secrets and tokens: the user types them.

1. Provision, **without** `ENABLE_DIRECT` (the #415 route is step 11, after the box is live):
   ```bash
   ssh-copy-id root@NEW
   scp ops/vps/provision.sh root@NEW: && ssh root@NEW 'bash provision.sh'
   ssh -t root@NEW 'passwd deploy'
   ```
2. On the PC, check the newest backup and note its timestamp `TS` (from the file name it prints):
   ```bash
   node scripts/verify-backup.js
   BK=/run/media/ngmint/Data/Backup/gomoku-vps-backups; TS=<TS>
   ssh deploy@NEW 'umask 077; mkdir -p ~/restore'
   scp $BK/{gomoku-$TS.db.gz,avatars-$TS.tgz,club-images-$TS.tgz} deploy@NEW:restore/
   ```
3. On NEW as `deploy`, before the app has ever been started:
   ```bash
   cd ~/gomoku-vn; TS=<TS>; umask 077
   gunzip -c ~/restore/gomoku-$TS.db.gz > server/db/gomoku.db && chmod 600 server/db/gomoku.db
   rm -f server/db/gomoku.db-wal server/db/gomoku.db-shm
   sqlite3 server/db/gomoku.db 'PRAGMA integrity_check;'     # must print ok
   mkdir -p server/data
   tar -xzf ~/restore/avatars-$TS.tgz -C server/data
   tar -xzf ~/restore/club-images-$TS.tgz -C server/data
   ```
4. New `~deploy/gomoku-vn/.env` (`chmod 600`), typed by the user:
   - `NODE_ENV=production`, `PORT=3000`, `GRACEFUL_DRAIN=1`
   - `JWT_SECRET`: a new random value is fine (`openssl rand -base64 48`); logins survive, sessions are DB rows
   - `CORS_ORIGIN` (every origin that serves the app), `CANONICAL_ORIGIN`, `LEGACY_HOSTS`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Google Console)
   - `ENGINE_OWNER_IDS`, `ENGINE_FILES_DIR=/home/deploy/gomoku-vn/server/engine-files`, `ENGINE_BUILD_ID`,
     `ENGINE_LEASES_ENABLED=true`
   - `DIRECT_*` come with step 11. `TURNSTILE_*` only with `TURNSTILE_ENABLED=1`.
5. Engine build (not in git), from the PC: `rsync -a server/engine-files/ deploy@NEW:gomoku-vn/server/engine-files/`
6. v2 SPA, from a clean worktree at the tip NEW cloned. Pass the host: `VPS_HOST` still points at OLD.
   ```bash
   git fetch origin && git worktree add --detach ../gomoku-vn-deploy origin/dev
   cd ../gomoku-vn-deploy && npm ci && npm --prefix client-v2 ci && ops/vps/push-v2-dist.sh deploy@NEW
   ```
   Afterwards: `git worktree remove ../gomoku-vn-deploy` from the main checkout.
7. Swap the build in, then start the app (needs step 3: the update script backs up the DB first):
   ```bash
   ssh deploy@NEW '~/update-gomoku.sh -y'
   ssh deploy@NEW 'cd ~/gomoku-vn && pm2 start ops/vps/ecosystem.config.cjs && pm2 save && pm2 kill'
   ssh root@NEW 'systemctl restart pm2-deploy'
   ssh deploy@NEW 'cat /proc/$(pm2 pid gomoku)/cgroup'   # must name pm2-deploy.service
   ssh deploy@NEW 'curl -s --retry 10 --retry-delay 1 --retry-connrefused -o /dev/null -w "%{http_code}\n" http://localhost:3000/'   # 200
   ```
   The `pm2 kill` + unit restart matters (#647): a daemon started over SSH stays in that login session, and a reboot then
   kills the app before its drain. Run no pm2 command between the two. App not back: repeat the second and third lines.
   If `origin/dev` moved since step 1, the update pulls, swaps the build and then fails at `pm2 restart` (no app
   yet): carry on with `pm2 start`.
8. SSH keys only. First confirm key login for `root` and `deploy` in a second terminal; keep this one open.
   The `00-` name matters: sshd takes the first value it reads, before `50-cloud-init.conf`.
   ```bash
   ssh root@NEW 'printf "PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n" \
     > /etc/ssh/sshd_config.d/00-hardening.conf && sshd -t && systemctl reload ssh'
   ```
9. Tunnel (the http2 drop-in from step 1 is already there). The user types the token:
   ```bash
   ssh -t root@NEW 'read -rsp "GomokuVPS tunnel token: " t; echo; cloudflared service install "$t"; systemctl is-active cloudflared'
   ```
10. Verify on the public URL (skill `vps-deploy` §3). Set `VPS_HOST=deploy@NEW` in `~/.config/gomoku-vps.env`
    (backup pull and uptime timers read it). Then `ssh deploy@NEW 'rm -rf ~/restore'` (it holds password hashes).
11. #415 direct route, on the now-live box. Do **not** rerun the whole `provision.sh`: its step 10 runs `git pull` +
    `npm ci` under the running app. Run its step-11 block alone, as root, with a **new** random origin name. Copy the kit from the PC (a clean checkout):
    never run or read it as root from `~deploy/gomoku-vn`, which the app's own user can change.
    ```bash
    scp -r ops/vps root@NEW:kit && ssh -t root@NEW
    # then, on NEW:
    { echo 'set -euo pipefail; CONTAINER=0; ENABLE_DIRECT=1'
      echo 'export DEBIAN_FRONTEND=noninteractive; step() { echo "== $*"; }'
      sed -n '/^if \[ "\$ENABLE_DIRECT" = 1 \]; then$/,/^fi$/p' /root/kit/provision.sh
    } > /root/kit/direct.sh
    ZONE=<zone> ORIGIN_HOST=o-<random>.<zone> bash /root/kit/direct.sh
    ```
    Then: `/etc/caddy/cf-token.env` (`CF_API_TOKEN=…`, `chmod 600`, user) → `systemctl enable --now caddy`; grey-cloud
    DNS record `o-<random>` → NEW's IP; CloudFront origin domain → that name; `.env`: `DIRECT_SOCKET_URL` (the
    CloudFront URL), `DIRECT_SOCKET_EDGE=cloudfront`, `DIRECT_EDGE_SECRET` (same value as the CloudFront origin header
    `x-gvn-edge`) → `pm2 restart gomoku --update-env`. Keep the origin name in `.agents/local/vps.md` only; delete
    the old record.

## Dry-run 2026-12-03 (containers, synthetic 5-user DB)
provision both in parallel 104 s, rerun 5 s (idempotent); migrate `--no-switch` 7 s total, **app downtime 3 s** (OLD stop → NEW 200).
Prod DB is 4.9 MB + 0.5 MB `server/data`, so copy adds seconds; the real cutover adds the tunnel switch (token typing, ~1-2 min)
and origin DNS.
Rerun 2026-12-22 (#647, with the v2 build copy): migrate `--no-switch` passed, app downtime 6 s; `provision.sh` copied
alone with `CONTAINER=1 ENABLE_DIRECT=1` passed. Not exercised in containers: ufw, swap, systemd units (pm2 startup, cloudflared, caddy), Caddy DNS-01, step 6.
