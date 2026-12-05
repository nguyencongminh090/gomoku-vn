# F554 — Open round robin: a no-show at the agreed time is decided only at the end date
**Status:** ✅ DONE 2026-12-05 — rule: grace 30 min; one ready -> walkover, none -> void 0-0 at once; fix-log 2026-12-05-554-rr-open-agreed-time-no-show
**Area:** server/managers/tournament/{TournamentManager.js,PairingLifecycle.js,tournamentState.js}
**From:** #550 review 2026-12-05   **Depends:** F550

## Problem
Nothing acts on `agreedTime`; only the pair deadline resolves a match. Open RR deadline = end date
(F550), so when B misses the agreed time, A (checked in) gets no walkover until the end date, weeks
later. The pair sits in Ready that whole time. Before F550 the deadline was hours away.
## Scope
1. Open RR only: at agreedTime + grace, resolve as the deadline would (one ready -> Walkover,
   none -> DoubleNoShow/replay). Pick and document the grace constant.
## Don't
- Change Swiss / DE / Team / legacy round-mode RR.
- Change the pair deadline (stays the end date).
## Traps
- Reschedule (approveReschedule) and organizerResolve change agreedTime: re-track the timer.
- Series pairing returns to Ready between games with the old agreedTime: must not fire mid-series.
- Replays before the end (F553) need their own agreed time.
## Why this way
Keeps "fast players never wait" (F550 goal). Not built: needs the grace rule.
## Done when
- jest: no-show at agreed time + grace -> walkover / void; series mid-way untouched; reload keeps it.
