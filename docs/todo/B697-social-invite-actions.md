# B697 — Room invite on the social notifications view has no Accept / Decline
**Status:** ✅ FIXED 2026-12-24 — 6 vitest cases (#697), client-v2 build; real-browser pass pending
**Area:** client-v2/src/pages/social.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
F443: a room invite in `#notifs` carried Accept and Decline. v2 renders every row as a link; the bell and the toast do have the buttons.

## Scope
1. Give the invite row the same actions and states (locked room, 409, 404) as the bell.
2. Turn the `test.fails` marked #697 in client-v2/tests/social-profile-settings.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/social-bell.test.js`

## Done when
- The guard passes as a plain test.
