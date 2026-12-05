# F550 — Round Robin: open schedule, no rounds, unlimited concurrent scheduling
**Status:** IMPLEMENTED on feature/rr-open-schedule 2026-12-05, not committed (decisions locked 2026-12-05, see planning.md)
**Area:** server/managers/tournament/{TournamentManager.js,pairing/roundRobin.js,PairingLifecycle.js}, client/js/tournament-detail.js, client/js/lobby-home.js, tests
**From:** user 2026-12-05, features/round-robin-open-schedule   **Depends:** —

## Problem
RR materializes one round at a time (`_advanceIfRoundComplete` waits for every pair), so fast players wait for the slowest pair and can only schedule the current-round opponent. RR pairs are fixed in advance, so rounds add nothing.
## Scope
1. At start: create every pair of active entries at once (no byes), under one synthetic `tournament_rounds` row (as DE does); `roundIndex` null.
2. Organizer sets RR start + end date; every pair deadline = end. At end, unstarted pairs go through existing deadline resolution, InProgress games finish. Complete when all pairs terminal.
3. Withdrawal: decide all of the entry's non-terminal pairs immediately (B241 rule, no longer at materialize time).
4. Refuse report/confirm of a time clashing with the entry's other Reported/Ready matches (code SCHEDULE_CONFLICT, client tells player to reschedule); also refuse check-in while another pairing is InProgress.
5. `scheduleMode` (open|rounds): all new RR = open; RR in flight at deploy restore as rounds and finish that way.
6. Client: no "Vòng X" / current-round header for open RR; my matches sorted by state then agreed time; cross table unchanged.
## Don't
- Change Swiss, Double-elim, Team, standings/tiebreak math, or the PairingLifecycle state set.
- Send N-1 separate notifications per player at start; batch.
## Traps
- `schedulingWindowMs` per pair at t0 = all N-1 matches overdue together -> mass walkovers.
- `tournament_pairings.round_id` is NOT NULL FK.
- Clash window (locked 2026-12-05): match length = 2 x main time + increments of an estimated move count (pick a documented constant, e.g. 2 x 60 moves); times clash if intervals overlap. Series pairings multiply by games. Say the window in the error.
- `team` format also reads `allRounds`; don't break it.
## Why this way
RR pairings have no dependency on results, so the whole schedule is known at t0. Rejected: keep rounds but allow scheduling future rounds early (still gates play). Knowledge: none yet.
## Done when
- jest: all pairs created at start, completion on last terminal pair, withdrawal, live-game guard, restore of both modes.
- jsdom: open RR renders without round labels. Real-browser pass with 3-4 players scheduling in any order.
## Implementation notes (2026-12-05)
- `ruleSet.scheduleMode` is set to 'open' at start and persisted (`updateTournamentRuleSet`); a started RR without it restores as rounds. Drafts made before #550 start open.
- Deviation: server falls back to start + window x (N-1) when `endsAt` is missing (API callers, pre-#550 drafts); the create form requires the end date for RR. Start refused once the end day has passed (TOURNAMENT_END_PASSED).
- Clash length (`roundRobin.estimateMatchMs`): per_game/blitz = 2 x main + increment x 120 moves; per_move = 120 moves x half the per-move cap (60 s -> 60 min); x games for series (raceToMargin = target + margin).
- Check-in guard: LIVE_GAME_CONFLICT (caller live elsewhere), OPPONENT_IN_GAME (ready opponent live elsewhere).
- Replay before the end keeps the end as deadline; after the end the old rule overruns -> #553.
- Not clash-checked (scope = report/confirm): organizerResolvePairing's final time, reschedule request/approve.
- Home my-matches (server/routes/home.js) sorted live, agreed by time, pending, unscheduled. Club pages have no create form (only tournaments.js emits tournament:create).
- Start notifications: per-pairing `pairing_changed` is already coalesced into one `tournament:pairings_patch`.
- Tests: server/tests/rr-open-schedule.test.js, client/tests/tournament-detail-rr-open.test.js; real-browser pass 4 players (scratchpad script) OK.
