# 2026-12-08 11:44 — #573 One flooding tab poisons the whole session

## Prompt
Review finding 4: after the flood disconnect every sibling and new tab is cut on its first event.

## Root cause
The bucket became shared per session, but the cut path returned before advancing the window or resetting the streak, which was harmless only while the bucket died with its socket. It also cut whichever tab sent the next event, not the flooder.

## Fix
- `SocketHandler.js` `rollWindows`: count events per socket in the window, cut the top sender, reset streak and window. The shared limit is unchanged.

## Verification
- `server/tests/multi-tab.test.js`: "flood cut on a shared session bucket": sibling whose event closes the window survives, siblings and new tabs work after 5 s, flooder that left by itself, returning flooder cut again, flood split over two tabs cut.
- `npm test` 350 suites / 6,316 tests; e2e `session-eviction` + `room-attachment` 6/6 (Chromium, throwaway DB). Branch `feature/573-same-session-multi-tab`, not committed.
