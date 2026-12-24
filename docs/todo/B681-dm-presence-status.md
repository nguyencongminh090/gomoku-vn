# B681 — DM thread no longer shows whether the partner is online
**Status:** ✅ FIXED 2026-12-24 (branch fix/681-dm-presence)
**Area:** client-v2/src/shell-ui.tsx, shell-store.ts
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The v2 DM drawer shows a status line only to guests (offline). Members saw online/offline and, for a friend,
"playing, away" (#490, #497).
Found by test and code reading; not reproduced in a browser.

## Scope
1. Show the partner status in the thread head through presence-view; off-page partners need `lobby:online_query {ids}`.
2. Turn the `test.fails` marked #681 in client-v2/tests/shell-social.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/private-chat-online-paging.test.js`

## Done when
- The guard passes as a plain test.
