# 2026-12-24 16:51 — #712 Create-tournament errors do not move focus to the field
## Prompt
"Work through the open TODO items" (#712)
## Root cause
`CreateTournamentModal.submit()` only called `setErr`; focus stayed on the submit button and no field was marked.
## Fix
`client-v2/src/tournament-modals.tsx`: `fail(fieldId, message)` focuses the field in the submit handler and sets
`aria-invalid` on it only; cleared on editing that field, on resubmit and on reopen. `start_time_past`: a past day ->
date (no time on it can pass), today -> time. Period and round-robin end date -> end date. Race: target if invalid,
else margin. Branch `fix/712-create-tournament-error-focus`.
## Native validation (unchanged)
The form has no `noValidate`, so `min`/`max`/step on number inputs block the submit button before this code runs:
out-of-range board count, rounds, series count, target and margin show the browser's own message. Users reach those
errors here only with an emptied field; max players (empty = no limit) is practically unreachable. Both start-time
errors, period and end date are reachable.
## Verification
`client-v2/tests/tournament-v1-guards.test.tsx`, "create form errors (#712)": 15 cases, 14 failed before the fix (the
reopen case guards the reset). Full file 154/154, client-v2 build OK. Tests dispatch `submit` on the form, bypassing
native validation. No real-browser check (focus scroll, date/time pickers, mobile keyboards). No stylesheet rule
matches `aria-invalid` on these inputs, so the mark is not drawn; the alert sits at the top and may be off-screen.
