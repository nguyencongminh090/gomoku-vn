# F628 — Repo script: real-app UI shots + measurements for home (and later other pages)
**Status:** ✅ DONE 2026-12-12 scripts/shoot-home.js + scripts/lib/measure-page.js; full matrix 28 runs 73 s, 0 console errors, 0 contrast fails, real DB untouched (ls diff). V2_ROOT=true needed (home is the v2 SPA); ctx.request.post (not fetch) for the signed-in cookie; networkidle never settles there, use load + selector. ~2 min seed end cause unconfirmed. Page-agnostic version for other pages left undone.
**Area:** scripts/shoot-home.js (new), from features/home-redesign-v2/tools/{shoot-real,seed-live,extra,flow,measure.inc}.js
**From:** #623 tooling, owner approved recording 2026-12-11   **Depends:** —

## Problem
#623 was verified with ad-hoc scratch scripts (throwaway DB server, socket seeding of live games, Playwright runs that
measure slide fit, h1 count/lines, overflow, contrast, running animations, console errors). Next redesign would
rewrite them again.

## Scope
1. One script: starts `server/index.js` on a spare port with `GOMOKU_DB_PATH` in a temp dir, seeds N live games
   (+ optional news, seated room), runs a viewport/state matrix (in/out, light/dark, vi/en, reduced motion, live 0/3),
   writes PNGs + report.json to a given folder, stops the server by PID, deletes the DB.
2. Seed in batches: seeded games end after ~2 min (seed sockets send no `room:presence`; confirm the cause).
3. Short README section in e2e/README.md; follow the playwright-e2e-safety skill.

## Don't
- Never touch `server/db/gomoku.db`; never `playwright install`; never `pkill -f` a pattern in the same command line.

## Traps
- Grace-room cap per IP (`ROOM_CLEANUP_PENDING`): wait ~45 s between seed batches.
- Default colour mode for a first visit is dark: set `gvn_color_mode` explicitly per run.
- Chromium rev: use the store's executablePath (skill), not the package default.

## Done when
- `node scripts/shoot-home.js --out <dir>` reproduces the #623 numbers in one run; DB and port cleaned up after.
