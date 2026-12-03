# 2026-12-03 15:23 — #532 capacity-test worker waits for `game:moved2`
## Prompt
do #532
## Root cause
#522 removed the legacy `game:moved` broadcast (server/socket/moved-emit.js emits only positional `game:moved2`);
scripts/capacity-test/worker.js still waited `once(mover, 'game:moved')`, so every move hit the 4 s `game:error`
timeout → 0 moves, FAIL.
## Fix
New `scripts/capacity-test/move-wait.js` `waitForMove(socket, players, ms)`: listens to `game:moved2`, decodes with
`client/js/moved-codec` using `game:init.players` (recovers `nextTurn`). Worker uses it. No server change.
## Verification
- `server/tests/capacity-test-move-wait.test.js` (3): real `emitMoved` → helper decodes; gameOver; timeout cleans listener.
- Throwaway server (`GOMOKU_DB_PATH` temp, PORT 3911): `orchestrator.js --rooms=3` PASS — 3/3 rooms, 90 moves,
  p95 1 ms, 0 errors. Real gomoku.db md5 unchanged.
