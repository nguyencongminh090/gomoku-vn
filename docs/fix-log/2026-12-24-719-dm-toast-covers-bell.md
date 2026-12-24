# 2026-12-24 23:57 — #719 A private-message toast covers the open notification panel
## Prompt
"orchestrator: do 719 720"
## Root cause
`ToastStack` (fixed top right, z 1200) ignored the open bell panel except for toasts that have a panel row (#716). A DM toast has no `notifId`. On phones the panel is full width with no height cap, so there was no free space.
## Fix
`shell-ui.tsx` `ToastStack`: same element gets `v2-toasts--bell` while the bell is open and scrolls to the newest toast. `app.css`: above 860px the stack moves to the left; at or below 860px it moves above the tab bar (or club composer) and shares the height 45/55 with the panel, both scrolling. DM read state, badge and chime unchanged. Branch `fix/719-dm-toast-covers-bell`; no `?v=` change.
Left alone: a tall panel still runs past the viewport when no toast shows.
Side effect (reasoned from the CSS, not measured): on phones the panel is capped only while toasts show, so when the last one expires it grows back, a scrolled list may jump and a row button may move under the finger.
## Verification
3 tests in `client-v2/tests/shell-social.test.tsx`, failing without the fix. Gate: cache-bust, typecheck, jest 5015/5015, client build, vitest 1800 passed / 2 skipped, e2e flow-tabs + leave-then-create-room 7/7.
Chromium, 2 DMs with the bell open: toasts on the panel 2/2 before and 0/2 after, at 375x667 and 1280x800. Not checked: iOS safe area, Firefox, WebKit, Home page.
