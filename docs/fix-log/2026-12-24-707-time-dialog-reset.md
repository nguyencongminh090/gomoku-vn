# 2026-12-24 16:46 — #707 Tournament time dialog loses the typed time on a live update
## Prompt
"Work through the open TODO items" (#707)
## Root cause
`TimePickerModal` cleared date, time and error in an effect on `[open, onClose]`. `pages/tournament.tsx` passes an inline `onClose`, so each page re-render from a live update ran the reset again.
## Fix
`client-v2/src/tournament-modals.tsx` `TimePickerModal`: the effect depends on `[open]` only, like `ReasonModal`. The page is unchanged (no memoised `onClose`). Branch `fix/707-time-dialog-reset`; no `?v=` bump.
## Verification
Three tests in `client-v2/tests/tournament-v1-guards.test.tsx` (time picker): typed values and focus survive `tournament:updated`; the missing-time error survives it; reopening starts empty with no error. The first two failed before the fix.
`npx vitest run tests/tournament-v1-guards.test.tsx` 139/139; client-v2 build OK. Not verified: real browser, full gate.
