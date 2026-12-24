# B698 — Challenge does not show the Elo stake or its other terms
**Status:** ✅ FIXED 2026-12-24 — row shows every term, bell and toast show the stake; browser pass pending
**Area:** client-v2/src/pages/social.tsx, src/shell-store.ts
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The challenge row omits `challenge.stake_swap`, the time control and the rule toggles (#222); the bell and toast summary omits the stake. The server sends `stake` and `settings`, so a player can accept a rated stake without seeing it.

## Scope
1. Show stake, time control and rule toggles on the row; show the stake in the bell and toast.
2. Turn the `test.fails` marked #698 in client-v2/tests/social-profile-settings.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/social-bell.test.js`

## Done when
- The guard passes as a plain test.
