# B685 — Tournament Manage menu does not close on an outside tap
**Status:** ✅ FIXED 2026-12-24 (branch fix/685-manage-menu-outside-tap)
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
Only the Manage button closes `#manage-menu`. v1 closed it on `pointerdown` outside (iOS fires no click on blank
areas).
Found by test and code reading; not reproduced in a browser.

## Scope
1. Close on an outside pointerdown.
2. Turn the `test.fails` marked #685 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/tournament-detail-withdraw.test.js`

## Done when
- The guard passes as a plain test.
