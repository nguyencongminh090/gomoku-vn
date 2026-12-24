# B718 — Cheat-report queue: two reports of the same millisecond come in random order
**Status:** ✅ FIXED 2026-12-24 — ties follow the filing order
**Area:** server/managers/CheatReportService.js (`openReports`)
**From:** CI run 51566242905 (first attempt) on dev 886d3dab, 2026-12-24   **Depends:** —

## Problem
The queue sorts by `created_at, id`, and `id` is a random UUID. Two reports filed in one millisecond therefore swap at random:
`cheat-reports.test.js` "lists game summary…" failed on CI (DAVE before CAROL). In production staff could see such a pair swapped.

## Scope
1. Break the tie by filing order.

## Don't
- Do not add a delay to the test: that hides the order bug.

## Done when
- A test with equal times and reversed ids keeps the filing order.
