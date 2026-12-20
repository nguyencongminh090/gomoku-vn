# 2026-12-20 23:03 — #656 Retry the mobile roster after a search timeout
## Prompt
Continue #656. Recover on reopen after clearing a search times out.
## Root cause
Changing the query left the previous first page marked current. After a timeout, unchanged presence made openSheet skip the request.
## Fix
On fix/656-roster-timeout, rooms-h.js invalidates phone results and older callbacks when the query changes.
An immediate first page cancels the debounce. Reopening reuses an in-flight first page on the same connection.
Desktop, paging and preview rendering are unchanged. Cache-bust --write rewrote zero files and verification passed.
## Verification
home.test.tsx covers timeout recovery, repeated reopening and a late reply during debounce. All 45 home tests and 4930 Jest tests passed.
Isolated Chromium with mocked replies and 51 online went from zero retries to one unfiltered offset-0 request and displayed the returned user.
Vitest passed 562 tests with three workers after a modal focus assertion failed on the first run. Jest warned about worker teardown.
