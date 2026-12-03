# B534 — e2e game-move-ack-resync hooks `game:move`, client sends `game:move2` since #522
**Status:** ✅ FIXED 2026-12-03 — spec hooks game:move2/game:moved2; chromium green on isolated server (fix-log #534)
**Area:** `e2e/game-move-ack-resync.spec.ts`
**From:** #533 real-browser pass, 2026-12-03   **Depends:** —

## Problem
"a dropped move packet recovers instead of freezing the board" fails: `dropOutgoing(page, 'game:move', 1)` never matches because the room page emits `game:move2` (game-ui.js:157, #522), so `__dropped` stays 0 (spec line 164).
## Scope
1. Make `dropOutgoing` calls target the event the room page actually emits (`game:move2`), or match both.
2. Rerun the whole spec against an isolated server (playwright-e2e-safety).
## Don't
- Don't change the client/server move protocol to fit the test.
## Traps
- Same staleness class as #532 (capacity-test waiting for `game:moved`): grep other e2e specs for `'game:move'`/`'game:moved'`.
## Done when
- `npx playwright test e2e/game-move-ack-resync.spec.ts --project=chromium` green on an isolated server.
