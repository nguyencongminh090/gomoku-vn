# B689 — Live-game rows lost the round, board and game number
**Status:** ✅ FIXED 2026-12-24 — live rows show round, team board and series game number (team rows keep the round, unlike v1)
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
A `#live-games` row shows names, score and the button only. v1 also named the round, the team board and the game
number of a series (`tdetail.live_game_num`).
Found by test and code reading; not reproduced in a browser.

## Scope
1. Add the meta line without joining facts with a middle dot.
2. Turn the `test.fails` marked #689 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/tournament-detail-live-games.test.js`

## Done when
- The guard passes as a plain test.
