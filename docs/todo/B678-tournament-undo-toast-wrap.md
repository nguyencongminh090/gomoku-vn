# B678 — Tournament undo toast: button label can wrap
**Status:** ✅ FIXED 2026-12-24 — 360 px static harness with the real CSS; branch fix/678-680-tournament-undo-toast
**Area:** client-v2/src/pages/tournament.css
**From:** #672 (v1 guard tm4-toast-undo-overflow, #557), 2026-12-22   **Depends:** —

## Problem
`.v2-tourn-toast button` has no `flex: none` / `white-space: nowrap`, so next to long text the undo label can wrap.
Found by static check only; not reproduced in a browser.

## Scope
1. Reproduce at 360 px, add the two declarations, turn the `test.fails` in client-v2/tests/css-page-guards.test.ts into `test`.
## Done when
- The label stays on one line inside the button.
