# B688 — Bracket tabs ignore arrow keys
**Status:** ✅ FIXED 2026-12-24 (arrow keys wrap and move focus; not checked in a real browser)
**Area:** client-v2/src/tournament-bracket.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The tablist sets roving `tabIndex` but has no key handler, so keyboard users cannot reach the other tabs.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Left/Right move and focus the tab.
2. Turn the `test.fails` marked #688 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/tournament-detail-slice3.test.js`

## Done when
- The guard passes as a plain test.
