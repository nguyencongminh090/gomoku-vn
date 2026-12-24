# B683 — Room entry overlay lost the slow-network hint and the fade-out
**Status:** ✅ FIXED 2026-12-24 (hint + fade restored; no real-browser pass)
**Area:** client-v2/src/pages/room.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
v1 showed `.game-overlay__slow` (`conn.lagging`) after 3 s and faded the overlay out; v2 has neither, the CSS is
still in game.css.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Add the hint line; restore the fade or delete the dead CSS.
2. Turn the `test.fails` marked #683 in client-v2/tests/page-load-guards.test.ts into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/room-entry-overlay.test.js`

## Done when
- The guard passes as a plain test.
