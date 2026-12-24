# 2026-12-24 23:57 — #720 The room-update burst test fails on a loaded machine
## Prompt
"orchestrator: do 719 720"
## Root cause
The test slept a fixed 230 ms, shorter than the drain on a slow machine. The unfinished drain left `_roomUpdateImmediate` set, so `_armRoomUpdateFlush` returned early and the next two `clearRoomUpdateSnapshot` tests failed.
## Fix
`server/tests/room-update-delta.test.js` only: poll until 40 rooms plus the yield mark (8 s deadline, 10 s test timeout); `afterEach` restores the slow mock, clears the 40 rooms and lets a queued drain run. Assertions unchanged, `state.js` untouched. Branch `fix/720-room-update-burst-test`.
## Verification
10 ms of work per room: 3 failures before, 24/24 after. A forced throw or timeout fails only the burst test. With the flush budget effectively infinite the 'between rooms' assertion still fails. Gate: cache-bust, typecheck, jest 5015/5015. Not run under real parallel load.
