# B682 — Online count drops to 0 on a non-numeric total
**Status:** ✅ FIXED 2026-12-24 — on fix/682-online-count-nan; test in client-v2/tests/home.test.tsx
**Area:** client-v2/src/pages/home.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
`Math.max(size, total ?? 0)` is NaN for a non-number and `setOnline` turns NaN into 0. The server does not send one
today.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Ignore a `total` that is not a finite number.
2. Turn the `test.fails` marked #682 in client-v2/tests/home.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/online-users-patch.test.js`

## Done when
- The guard passes as a plain test.
