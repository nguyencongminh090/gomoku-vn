# 2026-12-24 14:50 — #685 Tournament Manage menu does not close on an outside tap
## Prompt
"do #685"
## Root cause
The v2 page only toggled `#manage-menu` from the Manage button; v1's outside `pointerdown` handler was not ported.
## Fix
`client-v2/src/pages/tournament.tsx`: while the menu is open, a `document` `pointerdown` outside `.manage-wrap`
closes it (`pointerdown`, because iOS fires no click on blank areas). Branch `fix/685-manage-menu-outside-tap` off `dev`.
## Verification
`tournament-v1-guards.test.tsx`: the #685 `test.fails` is now `test` and passes. Not checked in a real browser or on iOS.
