# B556 — #555 walkover claim survives an approved reschedule
**Status:** ✅ FIXED 2026-12-06
**Area:** server/managers/tournament/PairingLifecycle.js (approveReschedule), TournamentManager.js
**From:** automated security review of #555 commit b57b7e32, 2026-12-06   **Depends:** #555

## Problem
`presentInWindow` (walkover claim, #555) is not cleared when the organizer approves a reschedule
(only path that changes agreedTime while Ready; organizerResolve runs from Reported, no check-ins).
A checks in around old time T1, reschedule to T2 approved: at T2 + grace, A absent + B absent ->
A wins a walkover; A absent + B present -> claimants {A, B} -> double no-show, B loses the walkover.
## Scope
1. approveReschedule clears `presentInWindow` (claims tied to the old appointment). Live
   `readyPlayers`/`readyAt` may stay: they lapse in ≤ 10 min anyway.
## Don't
- Change the #555 TTL or claim window rules.
## Traps
- Mid-series Ready anchors on readySince, not agreedTime: clearing claims there on a reschedule is
  still correct (the appointment moved).
## Why this way
Reset on the event that moves the anchor; storing the anchor per claim is more state for no gain.
## Done when
- jest (rr-open-schedule.test.js #555 block): claim at T1, approve reschedule to T2, at T2 + grace
  with only B checked in -> Walkover B; nobody -> DoubleNoShow (A gets nothing).
