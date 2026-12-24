# B703 — Club chat: @all / @officers does not mark the message row
**Status:** ✅ FIXED 2026-12-24 — a non-empty `mentioned` marks the row; guards in club-guards.test.tsx.
**Area:** client-v2/src/club-chat.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The server sends the delivered words (`['all','tatca']`, `['officers']`); `mentionsMe` looks only for my username, so the row is not highlighted (the word itself is).

## Scope
1. Mark the row when `mentioned` is non-empty (what `Text` already treats as me).
2. Turn the `test.fails` marked #703 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
