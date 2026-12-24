# 2026-12-24 16:42 — #711 Room rules opened from the ≡ menu drop the keyboard focus
## Prompt
"Work through the open TODO items" (#711)
## Root cause
`#btn-menu-rules` (`TopBar`, client-v2/src/pages/room.tsx) sits in `#room-menu` and `toggle('rules')` hides that menu, so
the browser drops focus to `<body>`. #692's Escape handler only hands focus back from inside the popover.
Confirmed before the fix by the orchestrator (dev 168b47b0, Playwright Chromium, isolated server and temp DB, guest in a
new room, keyboard only, 4 runs each at 1280x800 and 375x667): `activeElement` was BODY with `#rules-pop` open and still
BODY after Escape. `#btn-room-rules` visible at both widths. Control (opened from `#btn-room-rules`) returned correctly.
## Fix
The menu item's click (`rulesFromMenu`): if focus is inside `#room-menu`, focus `#btn-room-rules`, then open the rules.
The button, not the popover: it is outside the menu, visible at both widths, needs no wait for render, and Escape then
leaves focus on it. A click that does not focus the item moves nothing. Escape and outside-click handlers unchanged.
Twin `tournament-match.tsx`: its `TopBar` has no menu or rules popover, nothing to change.
Branch fix/711-menu-rules-focus.
## Verification
client-v2/tests/room-store.test.tsx: focus on the rules button after activating the menu item and after Escape (failed
before the fix, passes after); no-steal guard for this path (passed before and after). Full file 129 passed;
`npm --prefix client-v2 run build` OK.
Not verified: browser check by the orchestrator after the merge (including no focus ring after a mouse click or tap);
Safari, Firefox, real phone; full gate.
