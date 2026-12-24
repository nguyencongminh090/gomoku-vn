# B712 — Create-tournament dialog errors do not move focus to the field
**Status:** ✅ FIXED 2026-12-24 (Chromium 1280 and 375 px checked after the merge; see docs/fix-log/2026-12-24-712-create-tournament-error-focus.md)
**Area:** client-v2/src/tournament-modals.tsx (`CreateTournamentModal`)
**From:** agent note on #690, 2026-12-24   **Depends:** —

## Problem
Every validation error only sets `err`; focus stays on the submit button and no field is marked. Same defect as #690 in the
other dialog: start date, start time, period, round-robin end date, team boards and rounds, max players, series.

## Scope
1. On each error focus the field it is about and set `aria-invalid` on it.

## Done when
- A parameterised test: each error focuses its field.
