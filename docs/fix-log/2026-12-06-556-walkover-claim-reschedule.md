# 2026-12-06 10:44 — #556 Walkover claim survived an approved reschedule
## Prompt
"do #556" (from the automated security review of #555 commit b57b7e32).
## Root cause
#555 records a walkover claim in `pairing.presentInWindow` for a check-in around the agreed time.
`approveReschedule` (the only path that moves agreedTime while Ready) changed agreedTime but kept
the claims, so a check-in at the old time T1 still claimed at the new time T2 + grace:
A absent + B absent -> A walkover; A absent + B present -> claimants {A, B} -> double no-show.
## Fix
PairingLifecycle.approveReschedule clears `presentInWindow`. Live `readyPlayers`/`readyAt` stay
(they lapse on the 10 min TTL). TTL and claim window rules unchanged.
## Verification
- rr-open-schedule.test.js `#556` block (2 tests): claim at T1, reschedule to T2; only B at T2 ->
  Walkover B; nobody -> DoubleNoShow. Both failed before the fix.
- npm test: 332 suites, 6016 tests green.
