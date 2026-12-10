# 2026-12-10 07:56 — #600 v2 quick match: every game action refused
## Prompt
"do #600" (found by its real-browser pass).
## Root cause
`MatchHandler.makeRoom` pushes `room:joined` without attaching the socket; v1 attaches by loading `room.html`
(`room:join`). v2 renders the pushed room in place and `follow()` returns early, so `gameControl.canAct` refuses.
## Fix
`client-v2/src/room-store.ts` `onJoined`: a pushed room sends `enter({roomId})`. Server unchanged. Branch
`feature/v2-spa` 062d2a75.
## Verification
Kept test in `tests/room-store.test.tsx` (red before); real browser: quick match → resign → home. Accepted
challenge uses the same path, not run separately.
