# 2026-12-24 15:26 — #699 club chat: phones cannot edit, report or delete a message
## Prompt
"Work through the open TODO items" (#699).
## Root cause
The v2 port rendered `.cb-tools` without v1's `.cb-tools__more` button, long-press sheet or menu, while the shipped
`club.css` hides every other toolbar child on touch. So a phone had no message action at all.
## Fix
- New `client-v2/src/club-msg-actions.tsx` (port of v1 B476): toolbar with ⋯ and roving tabindex, desktop `.cb-menu`,
  `dialog.cb-sheet` shell + action sheet, 450 ms hold / contextmenu, "select text".
- `club-chat.tsx`: owns that state; delete / report move from inline panels to v1's sheets (the report panel could not
  shrink inside the fixed-height phone shell). Delete focuses Cancel, report the chosen reason; Cancel, Esc and
  backdrop return to ⋯, deleting focuses the composer; `startEdit` also focuses synchronously (phone keyboard).
- Quotes use v1's avatar + name + text: `.cb-quote` is a `32px 1fr` grid, so v2's bare text sat in the 32px column.
- CSS and i18n unchanged, no `?v=` bump. `tests/setup.ts` polyfills `showModal` / `close` (jsdom has neither).
## Verification
- `club-guards.test.tsx`: the #699 `test.fails` is now `test` + 7 tests; all 8 failed before the fix, pass after.
- client-v2 build OK; full vitest 1590 passed, 20 expected fail, 2 skipped.
- Not verified: real browser / phone (jsdom has no modal dialog, layout or touch).
