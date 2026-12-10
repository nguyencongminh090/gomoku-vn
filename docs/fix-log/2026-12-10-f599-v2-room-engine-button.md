# 2026-12-10 23:34 — #599 v2 room still offered "Phân tích bằng engine" after a game
## Prompt
"it seems \"Phân tích bằng engine\" in room not removed yet" (after the v2 cutover on prod).
## Root cause
The F580 prototype put `EnginePanel` in the room to prove the multi-thread engine; the F591 parity port kept it. v1's room has no engine; analysis lives on Replay (F594).
## Fix
Removed `EnginePanel` from `client-v2/src/pages/room.tsx`. Replay and `/v2/lab` keep it. `tools/v2-browser-check.js` now asserts the room has no button.
## Verification
New test in `room-store.test.tsx` (failed before); vitest 299/299 x3 (one earlier run: an unrelated admin test failed once); `tools/v2-browser-check.js` chromium all ok.
