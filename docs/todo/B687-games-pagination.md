# B687 — Tournament games pages: no gap for long runs, unnamed step buttons
**Status:** ✅ FIXED 2026-12-24 — v1 gap rule and step labels restored; not checked in a browser.
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
Every page number is rendered and `‹` `›` have no accessible name.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Collapse long runs into a text gap; label the steps (`tdetail.games_prev` / `games_next`).
2. Turn the `test.fails` marked #687 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/tournament-tables-m4.test.js`

## Done when
- The guard passes as a plain test.
