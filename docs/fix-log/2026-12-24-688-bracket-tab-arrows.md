# 2026-12-24 15:37 — #688 tournament bracket tabs ignore arrow keys
## Prompt
"Work through the open TODO items" (#688)
## Root cause
The bracket tablist in `client-v2/src/tournament-bracket.tsx` had roving `tabIndex` but no key handler
(lost in the v1 port), so unselected tabs were unreachable by keyboard.
Rule: `docs/knowledge/ui-ux/a11y-aria-keyboard-focus.md` (arrows move within a composite widget).
## Fix
`onTabKey` on the tablist: Left/Right select and focus the neighbour, wrapping like v1; only those two
keys call `preventDefault`. Bracket not moved onto kit `Tabs`. No `?v=` change. Branch `fix/688-bracket-tab-arrows`.
## Verification
`tournament-v1-guards.test.tsx`: #688 `test.fails` now `test` (both directions, both wraps, focus, one tab
stop) plus a test that other keys are not prevented; both failed before the fix. File: 132 passed,
1 expected fail (another item). `npm --prefix client-v2 run build` OK. Not checked in a real browser.
