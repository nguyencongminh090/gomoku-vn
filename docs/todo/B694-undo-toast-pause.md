# B694 — Tournament undo toast does not wait for pointer or keyboard focus
**Status:** ✅ FIXED 2026-12-24 (pause on hover/focus, keyboard focus to Undo and back; no real-browser pass)
**Area:** client-v2/src/pages/tournament.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
The toast always closes after 5 s. v1 paused it while the pointer or focus was on it and moved keyboard focus to
Undo after a keyboard registration (WCAG 2.2.1 / 2.4.3).
Found by test and code reading; not reproduced in a browser.

## Scope
1. Pause on hover and focus; after a keyboard registration focus Undo and give focus back after undo.
2. Turn the `test.fails` marked #694 in client-v2/tests/tournament-v1-guards.test.tsx into `test`.

## Traps
- v1 code: `git show ba638961^:client/js/tournaments.js` (pause, focusAfterRender)

## Done when
- The guard passes as a plain test.
