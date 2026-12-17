# 2026-12-17 12:23 — #649 Admin puzzle tab shows the page length instead of the open total
## Prompt
CI setup (#648): the first GitHub run failed in `admin.test.tsx`, "waitFor timed out".
## Root cause
`/api/puzzles/review` is paged. `PuzzlesTab` called `onCount(list.length)` (loaded page) over the correct `pagination.total` set by the admin page. The test passed on a fast PC only because `waitFor` caught the correct value before it was overwritten; with 2 CPUs it failed every time.
## Fix
`puzzles-tab.tsx`: keep the total in a ref, report it after the load, subtract one per decision. Left alone: the tab does not load page 2 when page 1 is finished.
## Verification
New test in `client-v2/tests/admin.test.tsx` (total 23, page of 2: 23, then 22 after a decision), red before the fix. client-v2 534/534, 3 runs on 2 CPUs. Not checked in a real browser.
