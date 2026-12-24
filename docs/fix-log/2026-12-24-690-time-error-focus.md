# 2026-12-24 15:39 — #690 Time dialog error does not move focus to the empty field
## Prompt
"Work through the open TODO items" (#690)
## Root cause
`TimePickerModal.submit()` only set `missingErr`; nothing moved focus, so it stayed on the confirm button.
## Fix
`client-v2/src/tournament-modals.tsx`: refs on the date and time inputs; `submit()` focuses the date field if empty,
else the time field, on every failed confirm. Other dialogs untouched. Branch `fix/690-time-error-focus`.
## Verification
`client-v2/tests/tournament-v1-guards.test.tsx`: #690 `test.fails` is now `test`, plus time-field, repeated-confirm
and both-filled cases; three failed before the fix. Full file 136/136, client-v2 build OK. No real-browser check
(native date/time picker focus, mobile keyboards).
