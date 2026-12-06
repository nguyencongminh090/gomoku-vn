# 2026-12-06 10:28 — #555 Tournament check-in never expired; a stale one started a game
## Prompt
"do #555" — rules chosen by the user: check-in TTL 10 min; a lapsed check-in keeps the walkover
claim only if it was made around the appointment.
## Root cause
PairingLifecycle.markReady added to `readyPlayers` with no timestamp, and nothing ever removed it
before Ready -> InProgress. A checks in and leaves; days later B checks in -> game starts, A loses on time.
## Fix
- config.TOURNAMENT_CHECKIN_TTL_MS = 10 min (env override).
- Pairing gets in-memory (not persisted, like readyPlayers) `readyAt` Map, `presentInWindow` Set,
  `readySince` (set by startNextGame). Reset wherever readyPlayers resets (create, hydrate, DE replay).
- markPairingReady prunes lapsed check-ins before the live-game clash check and before markReady;
  a repeat check-in refreshes the TTL; a check-in in the claim window joins presentInWindow.
- Claim window = [anchor - TTL, anchor + 30 min (#554 grace)]; anchor = agreedTime for the first
  game, the moment the pairing re-entered Ready for a mid-series / restart-interrupted game
  (agreedTime is stale there). No anchor -> no claim.
- Sweep also wakes at the earliest lapse (_trackPairingDeadline); _handlePairingDeadline on a lapse
  before the deadline only prunes, emits pairing_changed (client re-shows the check-in button), re-tracks.
- Walkover at deadline (resolveDeadline) and at agreedTime + grace (#554) counts claimants =
  live check-ins ∪ presentInWindow. Two claimants who never overlapped -> double no-show.
## Verification
- rr-open-schedule.test.js #555 block (10 tests): lapse at TTL vs TTL-1, stale days-old check-in,
  TTL refresh, lapse tick emits + does not decide, early lapsed check-in no claim (open RR and legacy
  round mode deadline), TTL-before-appointment claims, non-overlapping pair, mid-series anchor.
- Two #553/#554 tests now check in at the agreed time (they checked in 24 h early = no claim now).
- Full npm test 6014/6014. Server-only; no client change, no cache-bust.
## Known limits
- Client does not tell the player a check-in lapses after 10 min (no copy/countdown).
- Restart still drops all check-ins and claims (readyPlayers not persisted, as before).
