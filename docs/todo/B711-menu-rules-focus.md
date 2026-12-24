# B711 — Room rules opened from the ≡ menu by keyboard may drop the focus
**Status:** ✅ FIXED 2026-12-24 (branch fix/711-menu-rules-focus; docs/fix-log/2026-12-24-711-menu-rules-focus.md)
**Area:** client-v2/src/pages/room.tsx (`TopBar`)
**From:** agent note on #692, 2026-12-24   **Depends:** —

## Problem
`#btn-menu-rules` closes the menu it sits in, so the focused item is hidden and the browser probably moves focus to the page.
Escape then finds no focus inside `#rules-pop` and #692 does not bring it back. jsdom keeps the focus, so only a real browser shows it.

## Scope
1. Confirm in a real browser: Tab to ≡, Enter, "rules", Enter, then Escape.
2. If confirmed, move focus into the popover (or to `#btn-room-rules`) when the rules open from the menu.

## Don't
- Do not steal focus when Escape is pressed with focus elsewhere (#692 guards).

## Traps
- On a phone check that `#btn-room-rules` is visible: focus() on a hidden button does nothing.

## Done when
- After Escape the focus is on `#btn-room-rules` in a real browser, at desktop and phone width.
