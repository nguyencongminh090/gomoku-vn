# F599 — v2 SPA: PC build artifact, VPS deploy/rollback & full cutover
**Status:** ✅ DONE 2026-12-10 — prod cutover: `V2_ROOT=true`, build a72264dc
**Area:** `ops/vps/update-gomoku.sh`, `server/v2/**`, `server/index.js`, `package.json`, `e2e/**`, `docs/knowledge/vps-production-topology.md` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F591–F598

## Problem
Production VPS (2 GB RAM) runs `npm ci --omit=dev` (no Vite) and must never ship a stale `dist/` (#109). Cutover from `/v2` to `/` requires a commit-hash-verified PC build artifact, safe SPA catch-all routing, full test/E2E/capacity parity, and a rehearsed instant switch back to `client/` v1.

## Scope
1. PC build script stamps `client-v2/dist` with git commit hash; `ops/vps/update-gomoku.sh` verifies hash match before restarting and refuses a mismatch.
2. Wire v2 SPA catch-all on `/` behind a reversible env switch (keeping `client/` v1 intact for instant rollback) with COOP/COEP on every v2 HTML response.
3. Exclude `/api`, `/socket.io`, `/og`, `/en/...` SEO `<head>`, `/oauth-complete.html`, `/offline.html`, `/diagnostic.html` from SPA catch-all; preserve `#415` direct `:3001` listener, `/diag` parity, and `GRACEFUL_DRAIN=1`.
4. Port/replace client jsdom tests as needed, run full `npm test`, `client-v2` Vitest, Playwright E2E, `ws-check.js`, capacity test, VPS dry run, and rehearse switch back to v1.

## Don't
- Do NOT delete `client/` v1 during cutover or run `vite build` on the 2 GB VPS.
- Do NOT touch prod SQLite schema incompatibly with v1 rollback.

## Traps
- COEP is fixed per document load: every v2 HTML response (incl. 404 and `/en/...` SPA routes) must send COOP/COEP or multi-thread engine breaks after SPA nav.
- Cloudflare Web Analytics beacon: verify report POST on `dev.play3cr.win` or disable beacon on v2 per Owner Decision 2.
- 2026-12-10 firefox + webkit run on v1 and v2 (branch `fix/599-e2e-webkit`, spec races only): 186 passed / 6 skipped per UI, 3 browsers. Beacon trap: verified in F602. Merged to dev f4452e0f and pushed. Left: prod flip = owner's call.
- 2026-12-10 CUTOVER (owner go): `push-v2-dist.sh` + `V2_ROOT=true` + `update-gomoku.sh`, one restart, 0ea23707 → a72264dc, drain restored 1/1 game. Public: v2 + COOP/COEP on pages and 404, guest + socket OK, evil origin refused, 3 headless engines isolated, no console errors, RUM 204; purged `/` and `/index.html`. Rollback `~/v2-switch.sh off`. Not verified on prod: a played game, Google sign-in, installed PWA, real phone. `main` not updated.

## Why this way
Eliminates VPS OOM/stale-dist risk and guarantees zero-data-loss rollback to v1. Refs: `docs/knowledge/vps-production-topology.md`, `features/v2-architecture/planning.md`.

## Done when
- Commit-hash deploy guard verified, all test/E2E/`ws-check.js`/capacity gates green, VPS dry run + v1 rollback rehearsal completed, ready to merge `feature/v2-spa` → `dev` → `main`.

## Progress 2026-12-10 (code 0e700ce3 on `feature/v2-spa`; dev → v2-spa merge 37290b5a brought #595 in)
- Done: build stamp + deploy guard + switch + SEO parity + rollback aliases + PC dry run; details in fix-log 2026-12-10-f599-v2-root-deploy.
- Deviation: one artifact (Vite base stays `/v2/`, assets under /v2/assets in both modes) instead of a `/`-based build: the switch needs no rebuild.
- First VPS deploy order: copy `ops/vps/update-gomoku.sh` + `v2-switch.sh` to `~deploy/` (live copies, not pulled), then `push-v2-dist.sh`, then update.
- Done also: v1 E2E 64/64 (flag off), capacity PASS (flag on). Open for "Done when": VPS dry run + rollback rehearsal on the VPS (owner go), porting v1 Playwright specs to v2 pages. F602 and F604 are closed (2026-12-10), so they no longer block the prod flip.

## Review 2026-12-10
5 findings (v2-switch .env newline, push-v2-dist mkdir, update-gomoku chunk carry-over, lazyPage failure, `/Room` alias case) fixed 2026-12-10 on `fix/599-deploy-review` (uncommitted); fix-log 2026-12-10-f599-*. Nothing run on the VPS: re-copy `update-gomoku.sh` + `v2-switch.sh` to `~deploy/` after merge.

## VPS dry run 2026-12-10 (owner go: deploy + on/off rehearsal)
Prod 0ac5d245 → 0ea23707 (V2_ROOT off), then `v2-switch.sh on` (COOP/COEP + X-V2-Build on /, /rankings, /en/rankings, 404; ws OK) and `off` (v1 back, aliases 302): all OK, 0 games dropped.
Found: update-gomoku.sh SIGPIPE stop (fix-log 2026-12-10-f599-update-script-sigpipe; fix uncommitted, live copy already on VPS). Left: Playwright port; prod flip = owner's call.

## Playwright port 2026-12-10 (branch `feature/v2-e2e-port` off dev, worktree wt-580, WIP commit; stopped for PC shutdown)
- How: same specs, `E2E_UI=v2` + server `V2_ROOT=true` (shims in `e2e/helpers/fixtures.ts`; v2 gained `window.RoomState`/`setLanguage`, v1 `data-action`, prompt-area ids, `data-clock`). Run: temp `GOMOKU_DB_PATH`, PORT 3102, `AUTH_LIMITER_MAX=5000`, `PLAIN_HTTP_TEST=1`, matching `JWT_SECRET`/`CORS_ORIGIN`.
- v2 chromium: 60 pass, 3 skip (`test.fixme`), 1 fail `kick-blocked-interrupted` (passed in an earlier run: flaky or last edit, not checked).
- v1 chromium: stopped at ~25/64; one failure (`leave-then-create-room`, our URL regex) fixed, NOT rerun.
- client-v2 vitest 294/294 and `npm test` 7067/7067 at commit time.
- (fixed since) Fixme: `room-no-id-fallback` = real v2 gap (`/room` without id stays on entry overlay). `session-eviction` x2 = probably a TEST artifact (`seedSession` re-seeds `gvn_user` every load while v2 connects on /login): seed once on v2, un-fixme, rerun before calling it a bug.
- Later 2026-12-10: 3 v2 bugs fixed (fix-log f599-v2-bare-room, -kicked-notice, -clock-blank-frame), no fixme left; chromium v2 64/64 and v1 64/64, vitest 298/298, `npm test` 7067/7067. Next: firefox/webkit on both UIs; TEST-MATRIX note.
