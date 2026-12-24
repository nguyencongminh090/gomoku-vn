# B686 — A bare `?ready=` link no longer focuses the check-in button
**Status:** ✅ FIXED 2026-12-24
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
Without the hero-click intent nothing is emitted (correct, #542) but v1 also focused my check-in button.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Focus it after the first snapshot renders.
2. Turn the `test.fails` marked #686 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/tournament-detail-deeplink.test.js`

## Done when
- The guard passes as a plain test.
