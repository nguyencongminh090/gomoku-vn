# B695 — v2 never asks for desktop-notification permission
**Status:** ✅ FIXED 2026-12-24 — owner chose to restore the ask AND the notification itself (client-v2/src/dm-notify.ts; real browser not checked)
**Area:** client-v2/src (social, DM drawer)
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
v1 asked on the Message click and on the first send (B159, B220). client-v2 has no `Notification` call at all. May have been dropped on purpose: the owner decides.

## Scope
1. Owner decides: restore the ask, or close the item and turn the test into an assertion that nothing is asked.
2. Turn the `test.fails` marked #695 in client-v2/tests/home-user-card.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/user-card.test.js`

## Done when
- The guard passes as a plain test.
