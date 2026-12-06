# B568 — tmatch grace pause not enforced server-side + clock loses sub-second on pause
**Status:** ✅ FIXED 2026-12-07 (branch `fix/568-tmatch-grace-pause`, merged to `dev`; 5 kept tests, `npm test` 344/344 suites 6178 tests green, cache-bust OK)
**Area:** server/socket/handlers/TournamentMatchHandler.js (`_startGrace`, `onMove`, `tmatch:swap2_place`, `tmatch:swap2_choice`), server/managers/TimerManager.js
**From:** automated security review after pushing #564-#567 (2026-12-07), verified against code   **Depends:** #566

## Problem
1. `_startGrace` calls `timer.stop()` but `engine.status` stays `ongoing`; `onMove`, `tmatch:swap2_place`,
   `tmatch:swap2_choice` never check `tournamentGraceTimers`. While one player is away the other can still
   move, with no clock running for either side. (Medium)
2. `timer.stop()` / `timer.start()` across a grace window drops the partial second of the running tick; each drop
   can lose < 1 s. Total pause time is already bounded by the shared grace budget (`spendGraceBudget`). (Low)

## Scope
1. Decide behaviour first: should the present player be blocked during an opponent's grace? Check what the normal
   room does (`DisconnectHandler`) and mirror it.
2. If blocked: reject in the 3 handlers when `_graceEntriesOf(pairingId).length > 0` (new error code, e.g.
   `MATCH_INTERRUPTED`), client shows the existing interrupted state.
3. Finding 2: keep elapsed ms in `TimerManager.stop()` and resume with the remainder (or accept and close as WONTFIX).

## Don't
- Don't change the grace budget rules (#566/#567) or the room (non-tournament) grace.

## Traps
- `_resumeGrace` restarts the timer only when nobody is still away (`stillAway.length === 0`).
- Clock work: read `.claude/rules/diagnostic-page-sync.md` (TimerManager, timer-sync-core).

## Done when
- Regression test: move/swap2 during grace is rejected (or documented as allowed) in `server/tests/TournamentMatchHandler.test.js`.
- `npm test` green.
