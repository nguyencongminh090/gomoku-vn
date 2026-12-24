# B690 — Time dialog error does not move focus to the empty field
**Status:** ✅ FIXED 2026-12-24 — confirm focuses the first empty field; no real-browser check.
**Area:** client-v2/src/tournament-modals.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
On confirm with no time the inline error shows but focus stays on the button.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Focus the first empty field.
2. Turn the `test.fails` marked #690 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/schedule-picker.test.js`

## Done when
- The guard passes as a plain test.
