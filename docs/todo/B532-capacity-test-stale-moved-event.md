# B532 — capacity-test worker waits for `game:moved`, gone since #522
**Status:** ✅ FIXED 2026-12-03 — worker waits `game:moved2` via `move-wait.js`; `--rooms=3` PASS (90 moves, p95 1 ms). [fix-log](../fix-log/2026-12-03-532-capacity-test-moved2.md)
**Area:** scripts/capacity-test/worker.js (~156)
**From:** #526 SLO measurement 2026-12-03   **Depends:** —

## Problem
Since #522 the server broadcasts `game:moved2` (positional). The worker waits `once(mover, 'game:moved')`, so every
run reports "timeout waiting for game:error", 0 moves, FAIL (seen: 40 rooms, 40 errors).
## Scope
- Use the move ack (`emit('game:move2'|'game:move', …, ack)`) for latency, or decode `game:moved2` with `client/js/moved-codec`.
## Don't
- Don't re-add a legacy `game:moved` broadcast on the server.
## Done when
- `node scripts/capacity-test/orchestrator.js --rooms=3` PASSes against a current server.
