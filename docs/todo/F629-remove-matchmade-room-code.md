# F629 — Remove dead matchmade-session code left by quick match
**Status:** ✅ DONE 2026-12-12 (merged to dev 04615641)
**Area:** server/managers/{RoomManager,AbandonmentService,PairRoom}.js, server/socket/{state.js,handlers/GameHandler.js}, client/js/{room-ui,room-stage,room-socket}.js, client-v2/src/{room-store.ts,pages/room.tsx,room-extras.tsx}
**From:** #622 (2026-12-11)   **Depends:** #622 deployed, so no restored room still carries `matchmade`

## Problem
Only MatchHandler set `room.matchmade`. With it gone, the session logic (matchGames/matchMax, seat lock,
post-game prompt, auto-ready, `match_abandoned`, `cooldownLeftMs`, `err.match_*`) can no longer run.

## Scope
1. Confirm `matchmade =` has no writer left outside tests.
2. Remove the session branches, their serialized fields, strings and tests (match-session, room-matchmade-no-start-modal).
3. Decide with the owner what feeds repeat-leaver records now: `match_abandoned` fired only from matchmade rooms.

4. Drop `QUICK_RULES` from `server/managers/rules.js` (no caller since #622).

## Don't
- Don't touch disconnect grace budgets (`budgetFor`) or challenge series.

## Done when
- `rg -i matchmade` is clean outside fix-log/archives; `npm test` green.
