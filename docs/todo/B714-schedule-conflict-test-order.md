# B714 — Test "a schedule conflict is told…" fails when run alone
**Status:** ✅ FIXED 2026-12-24 — the test loads its own dictionary
**Area:** client-v2/tests/tournament-v1-guards.test.tsx
**From:** #693 merge, split test run, 2026-12-24   **Depends:** —

## Problem
`npx vitest run tests/tournament-v1-guards.test.tsx -t "a schedule conflict is told"` fails every time: the toast text is the
server's "x" because the `err.*` texts are not loaded. In the full file an earlier test calls `setLang`, which loads them. Reproduced 2026-12-24.

## Scope
1. Load the dictionary in the test (or the describe) that needs it.
2. Check the other tests of the file that say they must run last for the same reason.

## Don't
- Do not weaken the assertion to the raw server text.

## Done when
- The test passes alone and in the full file.
