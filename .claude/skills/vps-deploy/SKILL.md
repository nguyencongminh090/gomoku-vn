---
name: vps-deploy
description: "gomoku-vn production deploy/rollback on the VPS (play3cr.win): preflight, update-gomoku.sh, verify incl. websocket, rollback, .env changes, Cloudflare hostname changes, dev.play3cr.win test route. Load before pushing code to production, restarting the VPS app, editing the VPS .env, or touching tunnel/DNS for play3cr.win / dpdns / dev."
compatibility: claude-code-only
---

# Deploy to the VPS

Facts, topology and traps → `docs/knowledge/vps-production-topology.md` (read it once). The VPS address, tunnel IDs and
Cloudflare zone IDs are NOT in the repo (public): they are in the gitignored `.agents/local/vps.md` (every agent reads it; also in Claude memory `reference-vps-ssh`); if absent, ask the user.
Box setup and moving to a new VPS: `ops/vps/README.md` (`provision.sh`, `migrate.sh`; scripts there are the source of the VPS copies).
Secrets (JWT, Google keys, tokens, passphrases): **the user enters them; never print or retype them.**

## Rules
- Prod is outward-facing: **get the user's explicit go before the restart.** Restart drops every in-memory room/game and
  disconnects live players. Say so in the ask. "-y" only after that go. Starting the Actions workflow (§2) **is** the restart: same go needed.
- VPS pulls from GitHub → code must be on `origin/dev` first. Never edit files on the VPS tree (the script refuses a dirty tree).
- PC and VPS must never both serve real users (two DBs). Only `dev.play3cr.win` points at the PC.
- Never `pkill -f` a pattern that appears in your own command.

## 1. Preflight (local)
1. `git status -sb` on `dev`, nothing the deploy depends on uncommitted; the full gate green (`.claude/rules/testing.md` § Tests).
2. Pushed? `git push origin dev` (ask if not already authorised). CI on that exact commit green: `gh run list --workflow ci.yml --branch dev --limit 3`.
3. Schema change in the diff (`server/db/migrations/`)? Migrations run forward at startup and a code rollback does NOT undo them →
   the change must work with old and new code (note `data-schema-evolution`); a pre-deploy backup is taken by the script.
4. New/changed env var? Edit the VPS `.env` (step 4) **before** the restart so one restart applies both.
5. Optional dry run: `dev.play3cr.win` (§6).
6. `npm audit --omit=dev` (#529): a new high/critical in a runtime dep with a non-breaking fix → `npm audit fix` on a `fix/*` branch first, or note why it can wait. Record only actionable items.

## 2. Deploy
**A. GitHub Actions (default, #648):** deploys the `origin/dev` tip with the same two scripts, then runs `ws-check`. It refuses without a green CI run
on that commit. After the owner says deploy: `gh workflow run deploy.yml --ref main -f confirm=deploy`, then `gh run watch <id>`. No Approve step follows.
`deploy.yml` runs from `main`: a change to it needs a PR there. Its logs are public: never add raw remote output. Rollback stays by hand (§5).
Setup and secrets: `ops/vps/README.md` § Deploy from GitHub Actions.

**B. From the PC (Actions unavailable, or a step needs the box):** v2 SPA changed or not (v2 is always served at `/`, #638): first `ops/vps/push-v2-dist.sh` on the PC (clean tree at the VPS upstream tip); `update-gomoku.sh` refuses a missing/mismatched build before touching anything.
`ssh deploy@$VPS '~/update-gomoku.sh'` (prompts) or `… -y` after the user's go. It: lock → refuse dirty tree → `~/backup-gomoku.sh`
→ `git pull --ff-only` → `npm ci --omit=dev` only if package*.json changed → `pm2 restart gomoku --update-env` → GET `/` = 200 (retries) + log tail.
No new commits = exits after the backup with no restart. On any failure it stops and prints the rollback command.
Batch ssh calls into one session (`ControlMaster`): the box rate-limits new ssh connections.

## 3. Verify (prod, public URL — not just localhost)
- `curl -s -o /dev/null -w '%{http_code}' https://play3cr.win/` = 200; `POST /api/auth/guest` = 200.
- Websocket gate, the thing curl cannot see: `node .claude/skills/vps-deploy/ws-check.js https://play3cr.win https://play3cr.win` →
  when `TURNSTILE_ENABLED` is off: `ticket 200` + raw `AUTH_TICKET` + ticketed `PASS SOCKET CONNECTED`;
  when `TURNSTILE_ENABLED` is on: `ticket 403` + `PASS … AUTH_TICKET` (`ticket 503` = `TURNSTILE_*` missing = every browser refused);
  with `https://evil.example` → `PASS … AUTH_ORIGIN`. A step that hits a network failure (`fetch failed`, `websocket error`, timeout) is retried 2× and logged; 3 network failures = check the PC's connection first, not the server. (A plain polling curl is NOT proof: the origin check runs on connect.)
- Real connect = browser: open `/`, `POST /api/socket-ticket` 200, pm2 out log shows `[Socket] Connected` for that IP.
- `pm2 logs gomoku --err --lines 20 --nostream`: no new "bad origin"/crash lines for our own origins.
- Redirect check if touched: `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' -H 'Sec-Fetch-Dest: document' https://play3cr.dpdns.org/` → 302 to play3cr.win.
- Say what was NOT verified (real-browser game, Google login, installed PWA) instead of "all good".

## 4. `.env` on the VPS
Back up first (`cp -p .env .env.bak-<why>`), edit only the needed lines, keep chmod 600, then `pm2 restart gomoku --update-env`
(env is read at start only). Every origin that serves the app must be in `CORS_ORIGIN` (comma list: socket auth + origin-guard read it).
Secrets: have the user run the one-liner (`grep … | ssh … 'cat >> .env'`) or paste themselves; confirm with `grep -c`, never `cat`.

## 5. Rollback
Code: run the exact command `update-gomoku.sh` printed. Server and client go back **together**: `cd ~/gomoku-vn && git reset --hard <OLD> &&
npm ci --omit=dev && rm -rf client-v2/dist && mv client-v2/dist.prev client-v2/dist && pm2 restart gomoku`. The two `dist` steps apply only when
that deploy swapped a build in: check that the stamp of `dist.prev` is `<OLD>` first. Only one previous build is kept, and the scripts
accept only the upstream tip: to go further back, `git revert` on `dev` and deploy normally (§2). Then re-verify (§3), including that the `X-V2-Build` header is `<OLD>`.
DB only if a migration/data change broke it: `pm2 stop gomoku`, restore the newest good `~/backups/gomoku-*.db.gz`
(`gunzip -c … > server/db/gomoku.db`, remove `-wal`/`-shm`), `integrity_check`, start. Restoring loses everything written since that backup — ask first.
Domain move rollback = flip the CNAME back to the previous tunnel target (§7).

## 6. Test before deploy: dev.play3cr.win → PC
Run the app on the PC with `CORS_ORIGIN=https://dev.play3cr.win npm run dev` (or add it to the PC `.env`), then `ws-check.js https://dev.play3cr.win https://dev.play3cr.win`.
PC DB is a stale snapshot: tests there never touch real users. Google login there needs its callback URI added in Google Console.

## 7. Cloudflare hostname changes (mcp cloudflare-api)
Order: add hostname to the target tunnel's ingress (before the 404 catch-all) → change/create the proxied CNAME to
`<tunnel-id>.cfargotunnel.com` → **also remove the hostname from the old tunnel's ingress** (a stale route gave ~25 % 502s) →
add the origin to `CORS_ORIGIN` + restart if it serves the app → 20× curl loop shows no 502. Edge redirect rules (e.g. www → apex) sit in front; leave them unless asked.

## Don't
- Don't deploy with a dirty VPS tree, unpushed code, or without the user's go for the restart.
- Don't delete the old DB/backup copies, or run a full-DB restore, unasked.
- Don't print or copy secrets; don't `cat` the VPS `.env`.

## 8. Engine build files (#405, not in git)
`server/engine-files/<hex12>/` (rapfi-*.wasm/.js/.data) is gitignored, so `git pull` never brings it. To enable the engine on prod:
`rsync -a server/engine-files/<hex12> deploy@$VPS:~/gomoku-vn/server/engine-files/` → VPS `.env` (§4): `ENGINE_FILES_DIR=/home/deploy/gomoku-vn/server/engine-files`,
`ENGINE_LEASES_ENABLED=true`, optional `ENGINE_BUILD_ID=<hex12>` → restart (user's go). A new build = new hash dir; rsync it, switch `ENGINE_BUILD_ID`, restart; delete the old dir later.
The build is private GPL code: `ENGINE_OWNER_IDS=<user id,…>` must list only the owner's own accounts (empty = nobody gets it, whatever their role). Anyone else who receives the WASM is owed its source. See `features/rapfi-engine/accuracy-requests.md`.

## 9. Editing the box scripts (`ops/vps/*.sh`)
- `set -o pipefail` + `cmd | head` = SIGPIPE 141 ends the script half way (#599: code pulled, no restart). Limit inside the command (`git log -20`).
- Every check that can fail runs **before** the step that stops the old app or box (#647: `migrate.sh` stopped OLD, then aborted).
- pm2 must run under its systemd unit (`pm2-deploy.service`), not an ssh login scope, or a reboot kills the app before the drain (#647).
- Root never reads or runs a file from the `deploy`-owned clone (#647): copy the kit to `/root` or clone into a root-owned temp dir.
- A new data directory must be added to `backup-gomoku.sh` and the PC pull's retention list (#531: club images were never backed up).
- Tests: `npx jest server/tests/vps-`; `ops/vps/dryrun/run.sh` runs the move in containers. State what only a real box can prove.
