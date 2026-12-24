# B701 — Club poll: a late tick repaints over my vote
**Status:** ✅ FIXED 2026-12-24 — polls ride the message tick, so they use the same per-row version guard as edits.
**Area:** client-v2/src/club-chat.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
A poll tick sent before a vote and answered after it overwrites the card with the old state until the next tick. Edits have a per-row version guard; polls do not.

## Scope
1. Version the poll the same way as edited text.
2. Turn the `test.fails` marked #701 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
