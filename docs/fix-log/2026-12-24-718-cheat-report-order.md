# 2026-12-24 17:37 — #718 Cheat reports of the same millisecond came in random order
## Prompt
Owner agreed to record and fix the test that turned CI red after the push of #707-#714.
## Root cause
`openReports` ordered by `created_at, id`; `id` is `crypto.randomUUID()`, so equal times gave a random order. Not caused by the
merges of that push (no server file changed). Forcing equal times failed the old test in 6 of 8 runs.
## Fix
`server/managers/CheatReportService.js` `openReports`: `ORDER BY created_at, rowid` (the table keeps its rowid; no schema change).
Branch `fix/718-cheat-report-order` off dev; no `?v=` bump.
## Verification
New test in `server/tests/cheat-reports.test.js`: equal times, reversed ids; failed before, passes after. The old test passes 5/5 with
equal times forced. cache-bust, typecheck and `npm test` run before the commit; client-v2 is untouched. No browser check.
