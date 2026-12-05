# F553 — Open round robin: a double no-show at the end date replays past the end
**Status:** ✅ FIXED 2026-12-05 — rule: void 0-0 at/after end; fix-log 2026-12-05-553-rr-open-end-date-void
**Area:** server/managers/tournament/TournamentManager.js (_handlePairingDeadline, _createReplayPairing)
**From:** #550 implementation 2026-12-05   **Depends:** F550

## Problem
Open RR pair deadline = end of the organizer's end day (F550). An unplayed pair with nobody checked in
resolves as DoubleNoShow -> void/replay with deadline now + schedulingWindowMs, up to NO_SHOW_REPLAY_CAP
(then higher-seed walkover). So the tournament can run up to cap x window past its end date.
F550 kept this because the locked decision says "existing deadline rules".
## Scope
1. Decide: keep overrun, or at/after the end date resolve a double no-show terminally (e.g. 0-0 / DoubleNoShow, no replay).
## Don't
- Change Swiss / DE / Team replay behaviour.
## Traps
- DoubleNoShow records no completedPairings entry: standings must still be correct.
## Why this way
Not built: needs the user's rule choice.
## Done when
- jest: end-date double no-show follows the chosen rule; tournament completes on time.
