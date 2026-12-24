# B693 — Tournament register button stays busy when the server never answers
**Status:** ✅ FIXED 2026-12-24 (list page; not checked in a real browser)
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The list marks a row pending on register / undo and clears it only on a list update or `tournament:error`. v1 dropped
pending after 10 s.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Clear the pending mark after 10 s.
2. Turn the `test.fails` marked #693 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 code: `git show ba638961^:client/js/tournaments.js` (pendingTimer)

## Done when
- The guard passes as a plain test.
