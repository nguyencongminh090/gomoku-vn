---
name: tournament-match-lifecycle
description: Tournament pairing states, check-in, no-show, rescheduling, clock slots during openings, and what a match must do on drop, restart and mid-opening end
domain: gomoku-vn
tags: tournament,pairing,check-in,no-show,walkover,clock,swap2,renju,auto-queue
apply_when: "Before changing TournamentManager.js, PairingLifecycle.js, TournamentMatchHandler.js, tmatch-store.ts, pages/tournament*.tsx, deadlines, check-in, walkovers, or openings in a tournament match"
sources: "fix-log 2026-11-21-427/430, 2026-11-25-472, 2026-12-04-542, 2026-12-05-553/554, 2026-12-06-555/556/565, 2026-12-07-565b/568; docs/todo F561 F642 B669; code read 2026-12-22"
last_reviewed: 2026-12-22
confidence: high
---
# Tournament match lifecycle

## Why this note exists
Eleven fixes in three weeks (2026-11-21 → 12-07) came mostly from four causes: a time or claim that outlived what it belonged to, a clock slot confused with a seat, a rule
enforced only in the client, and a room fix not carried over to matches.

## Facts and rules
1. **States:** a pairing is `Ready` until both players check in, then `InProgress`; between series games it returns to `Ready`. Terminal results include
   `Walkover` and `DoubleNoShow`: a list that filters only `Completed` shows dead pairings (#552, use `TERMINAL_STATES`).
2. **A check-in expires** (`TOURNAMENT_CHECKIN_TTL_MS`, 10 min). `readyPlayers`, `readyAt`, `presentInWindow` live in memory only: a restart forgets them.
3. **Walkover claim** = a check-in inside `_checkInClaimWindow`: from TTL before the appointment to the grace after it. It survives the lapse, but not
   a new appointment: `approveReschedule` clears it (#556). Anything new that moves `agreedTime` must do the same.
4. **`agreedTime` is stale after the first game.** Mid-series, or after a restart interrupted a game, the anchor is `readySince`. Check `startedAt` / `games`
   before using `agreedTime`.
5. **No-show outcome depends on the mode.** One present → walkover. Nobody present:

   | Case | Result |
   |---|---|
   | Open round robin, agreed time + `RR_OPEN_AGREED_TIME_GRACE_MS` (30 min) | void 0-0, no replay (#554) |
   | Open round robin, at or after the end date | void 0-0, no replay, ends on time (#553) |
   | Auto-queue (`AUTO_QUEUE_GRACE_MS`, 10 min) | void 0-0; double elimination: the higher seed advances (#561) |
   | Other | replay up to `NO_SHOW_REPLAY_CAP` (2), then the higher seed; team: double no-show |

   These are the owner's rules. Ask before changing one. A new rule must state all four rows.
6. **One sweep, earliest event wins.** `_trackPairingDeadline` watches the minimum of deadline, no-show time, check-in lapse and absence. Call it after
   every change to any of them, including on reload.
7. **Auto-queue skips the tournament page** (#642): paired players go straight to `/tournament-match`, which checks them in and waits. Leaving that page
   un-readies them (`leftWaiting`); at the no-show, a player who stayed there beats one who came and left (owner, #642). Scheduled tournaments still check in by button; series game 2+ also keeps the button.
8. **A URL is not a gesture.** `?ready=` only focuses the button unless a same-origin click stored a fresh intent (`takeReadyIntent`, #542).
9. **Clock slots follow stone colour, not seats.** Seats swap on odd games and openings assign colours late, so always use `timerSlotFor(engine, userId)`.
   Until colours exist, `'black'` means the first mover.
10. **Every exit of an opening remaps the clock** (`remapClockForOpening`) and emits `timer_sync`. Exits: `swap2_choice` done **and** `swap2_place` done
    (Renju ends on the picked fifth stone, #565b). A new opening rule means checking both.
11. **`per_move`:** each step of a Renju opening refreshes the actor's window (`refreshOpeningClock`); Swap2 does not (#427).
12. **A game can end mid-opening.** `players[].color` is null then: records, ratings and logs use `engine.recordColor(userId)` (#430).
13. **The server enforces the grace pause.** Move, `swap2_place` and `swap2_choice` answer `MATCH_INTERRUPTED` while anyone is in grace (#568). A new
    match event needs the same guard, after the `moveId` replay check.
14. **Reconnect = subscribe again** (`resubscribe()` in `tmatch-store.ts`, #472). After a restart the match no longer exists. An auto-queue pairing
    in `Ready` answers with the waiting state; anything else answers `NO_ACTIVE_MATCH`, which must lead the page out, not leave a live-looking board. No turn watchdog yet (#669).

## Verify before calling it fixed
- `server/tests/rr-open-schedule.test.js` (time rules), `TournamentMatchHandler.test.js` (clock, grace, openings), `tournament-auto-queue-waiting.test.js`.
- Time rule: test 1 ms before and at the limit, after a reschedule, mid-series, and after a reload.
- Clock rule: game 1 **and** game 2 of a series, once per opening rule, with the second player moving first.
- Then check the casual-room twin (`.claude/rules/consistency.md`).

## Do not use when
Casual rooms only (`realtime-reliability-resync.md`), clock display maths (`server-client-clock-sync.md`), forbidden moves (`renju-rif-rules.md`).

## Related
`pattern-state.md`, `presence-and-abandonment.md`, `multi-tab-sessions.md`, `renju-rif-rules.md`.
