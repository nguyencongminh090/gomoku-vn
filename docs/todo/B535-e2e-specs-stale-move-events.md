# B535 — other e2e specs still use `game:move` / `game:moved` (gone since #522)
**Status:** ✅ FIXED 2026-12-03 — turn-watchdog-resync hooks game:moved2; other 3 specs still valid (legacy game:move accepted), see fix-log #535
**Area:** `e2e/turn-watchdog-resync.spec.ts`, `e2e/special-cell-rejection.spec.ts`, `e2e/concurrent-move-race.spec.ts`, `e2e/move-validation.spec.ts`
**From:** #534 trap grep, 2026-12-03   **Depends:** —

## Problem
Server broadcasts only `game:moved2` (moved-emit.js) and the room page emits `game:move2`. Found by grep:
- turn-watchdog-resync.spec.ts:50-54 wraps `game:moved` listeners (none exist → drop never happens).
- special-cell-rejection.spec.ts:34-38 waits for `game:moved` after `emit('game:move')`.
- concurrent-move-race.spec.ts:52 / move-validation.spec.ts:35 emit `game:move` (still accepted? verify) — check what they wait for.
## Scope
1. Per spec: hook/wait on `game:moved2` (decode with `client/js/moved-codec`, as #532/#534 did) where needed.
2. Run each spec on an isolated server (playwright-e2e-safety; env recipe in fix-log #534).
## Don't
- Don't change the client/server move protocol to fit the tests.
## Done when
- The four specs green on chromium against an isolated server.
