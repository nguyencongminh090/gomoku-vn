# B707 — Tournament time dialog loses the typed time on a live update
**Status:** ✅ FIXED 2026-12-24 (reproduced in jsdom; reset now runs only when the dialog opens)
**Area:** client-v2/src/tournament-modals.tsx (`TimePickerModal`)
**From:** agent note on #690, 2026-12-24   **Depends:** —

## Problem
`TimePickerModal` clears date, time and error in an effect on `[open, onClose]`, and pages/tournament.tsx passes an inline
`onClose` (new on every render). A live tournament update while the dialog is open should therefore wipe what was typed.
Found by code reading; not reproduced.

## Scope
1. Reproduce in a test: open the dialog, type a date, fire a tournament update, check the fields.
2. Reset only when the dialog opens.

## Don't
- Do not fix it by memoising `onClose` in the page: the next caller brings it back.

## Done when
- The new test fails before the fix; reopening the dialog still starts empty.
