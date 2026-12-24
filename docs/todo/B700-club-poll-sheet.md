# B700 — Club poll sheet lost the v1 editing and validation
**Status:** ✅ FIXED 2026-12-24 (poll sheet restored in client-v2/src/club-poll-sheet.tsx; real-browser pass not done)
**Area:** client-v2/src/club-chat.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
`/binhchon Q | A | B` puts the whole string in the question. Also missing from v1 (B479): reorder and remove buttons, Enter adds the next option (today it submits), per-field errors with a summary, duplicate detection, counters.

## Scope
1. Split the slash argument; restore the B479 controls and checks (server `validatePoll` is the reference).
2. Turn the `test.fails` marked #700 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
