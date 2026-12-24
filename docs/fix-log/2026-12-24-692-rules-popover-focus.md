# 2026-12-24 15:30 — #692 Escape on the room rules popover loses the keyboard focus
## Prompt
"Work through the open TODO items" (#692)
## Root cause
`TopBar`'s Escape handler (client-v2/src/pages/room.tsx) only did `setPop(null)`: the panel holding the focused
element was hidden and nothing took the focus. The v2 port dropped v1's `opener[0].focus()` (room-ui.js).
## Fix
Same handler: if focus is inside the open panel, focus its nav button before closing (≡ menu -> `#btn-room-menu`,
rules -> `#btn-room-rules`). `#btn-menu-rules` is inside the closed menu, so rules opened from it go to
`#btn-room-rules`, as in v1. Unlike v1, focus elsewhere is left alone. Outside click and scrim unchanged.
Branch fix/692-rules-popover-focus.
## Verification
client-v2/tests/room-store.test.tsx: guard flipped to `test`, plus rules-from-menu and ≡ menu (3 failed before the
fix); no-steal guard for both popovers (passed before; fails when the focus call is made unconditional).
Full file 127 passed; `npm --prefix client-v2 run build` OK.
Not verified: real browser. There, opening the rules from the ≡ menu by keyboard probably drops focus to `<body>`
(the clicked item is hidden); Escape before tabbing into the popover would then leave it there. jsdom keeps it.
