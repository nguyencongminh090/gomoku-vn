# 2026-12-08 11:44 — #573 Stale online list after logout / account lock

## Prompt
Review finding 3: `closeUserSockets` / `closeSessionSockets` broadcast nothing; lobby watchers keep the user.

## Root cause
Eviction itself takes the user off the list, before `disconnect`. The disconnect snapshot then compares offline with offline.

## Fix
- `state.js`: both go through `_closeSockets`, which calls `broadcastOnlineUsers` after the loop (a diff, so no-op when nothing changed). Evict-first order kept.

## Verification
- `server/tests/multi-tab.test.js`: "online list after account lock / logout" (both functions): watcher gets `lobby:online_patch` with the user in `left`.
- `npm test` 350 suites / 6,316 tests; e2e `session-eviction` + `room-attachment` 6/6 (Chromium, throwaway DB). Branch `feature/573-same-session-multi-tab`, not committed.
