# B692 — Closing the room rules popover with Escape loses the keyboard focus
**Status:** ✅ FIXED 2026-12-24 — Escape returns focus to the nav button of the open popover when focus was inside it.
**Area:** client-v2/src/pages/room.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
Escape closes `#rules-pop` (and the ≡ menu, same handler in `TopBar`) but focus does not go back to the button that
opened it; it falls to the page. v1 returned it to the opener.
Found by test and code reading; not reproduced in a browser.

## Scope
1. On Escape, focus the opener when focus was inside the popover.
2. Turn the `test.fails` marked #692 in client-v2/tests/room-store.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/room-nav-rules.test.js`

## Done when
- The guard passes as a plain test.
