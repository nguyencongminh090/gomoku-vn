# 2026-12-19 02:00 — untracked Create-room dialog no longer focuses the name input (mobile keyboard)
## Prompt
"Khi tạo bàn, khung input tự focus làm hiện bàn phím trên UI mobile. Tôi muốn không tự focus."
## Root cause
`Modal` (kit.tsx) focuses the first input/select on open; in the create-room dialog that is the room-name field, which raises the on-screen keyboard.
## Fix
New `Modal` prop `noAutoFocus` focuses the dialog box itself; only the create-room dialog (home.tsx) sets it. Other dialogs unchanged.
## Verification
home.test.tsx: new assertion (activeElement is the form, not #room-name). Real phone not checked.
