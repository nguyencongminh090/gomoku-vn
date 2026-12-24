# B705 — Club chat: deleting my own message uses the "someone else" title
**Status:** ✅ FIXED 2026-12-24 (title picked by `delMsg.mine`; jsdom only)
**Area:** client-v2/src/club-chat.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The delete dialog always shows `clubs.delete_title_other` with the author's name, also for my own message. v1 asked `clubs.confirm_delete_message`.

## Scope
1. Pick the title by `delMsg.mine`.
2. Turn the `test.fails` marked #705 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
