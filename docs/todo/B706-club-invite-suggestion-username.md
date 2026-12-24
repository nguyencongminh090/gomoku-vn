# B706 — Club invite suggestions show no @username
**Status:** ✅ FIXED 2026-12-24 — suggestions show `Name (@username)` (client-v2/tests/club-guards.test.tsx).
**Area:** client-v2/src/pages/club.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
A suggestion shows the display name only, so two players with the same name look identical. v1 showed `Name (@username)`.

## Scope
1. Show the username on each suggestion.
2. Turn the `test.fails` marked #706 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
