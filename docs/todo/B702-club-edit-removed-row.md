# B702 — Club chat: edit mode survives when the edited message is deleted
**Status:** ✅ FIXED 2026-12-24 — edit mode ends when a tick removes the edited row
**Area:** client-v2/src/club-chat.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The 8 s interval holds the first render's `fetchChat`, where `editing` is always null, so `endEdit` never runs for a row removed by a tick. The composer stays in edit mode for a message that is gone.

## Scope
1. Read the current editing id from a ref.
2. Turn the `test.fails` marked #702 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
