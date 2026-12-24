# B691 — My path lost the "next round waits" and "last round" steps
**Status:** ✅ FIXED 2026-12-24 — wait step (no open match) and end step restored; not checked in a browser.
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
In a swiss or round-robin event v1 showed, after my open match, "waiting for round n" and "last round". v2 ends at
the open match (double elimination still announces the next one). `tdetail.next_round_wait`, the open round robin's `tdetail.step_rr_open_end` and
`tdetail.step_last_round` are unused. Found by test and code reading; not reproduced in a browser.

## Scope
1. Add the two steps after the current one.
2. Turn the `test.fails` marked #691 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/tournament-detail-m4.test.js`

## Done when
- The guard passes as a plain test.
