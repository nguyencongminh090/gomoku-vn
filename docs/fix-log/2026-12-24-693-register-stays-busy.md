# 2026-12-24 15:19 — #693 Tournament register button stays busy when the server never answers
## Prompt
"Work through the open TODO items" (#693)
## Root cause
The v2 port of the tournament list kept v1's pending map but not its 10 s `pendingTimer`: a row's mark
was cleared only by a list update or `tournament:error`, so a lost answer left the button busy.
## Fix
`client-v2/src/pages/tournament.tsx` `TournamentListView`: `armPendingTimeout` (one shared timer, re-armed
on register and undo, as in v1) clears the pending map after 10 s; cleared on unmount.
Detail page `regPending` unchanged (out of scope; v1's detail page had no timeout either).
Branch `fix/693-register-stays-busy`. No `?v=` bump.
## Verification
`client-v2/tests/tournament-v1-guards.test.tsx`: #693 guard is now a plain `test` (busy at 9.9 s, free at
10.1 s); new test for an unanswered undo. Both failed before the fix, file passes after.
`npm --prefix client-v2 run build` OK. Not verified in a real browser; full gate and e2e not run.
