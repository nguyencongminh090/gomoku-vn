# F566 — Tournament match: pause clock on disconnect + cumulative grace budget (room parity)
**Status:** ✅ DONE 2026-12-06 (feature/566-tournament-disconnect-grace, uncommitted)
**Area:** server/socket/handlers/TournamentMatchHandler.js, DisconnectHandler.js (shared core), client/js/tournament-match.js
**From:** user 2026-12-06 "Có thể fix theo phòng thường" + "lấy nó làm chuẩn"   **Depends:** #565

## Problem
Room pauses the clock on disconnect (`startDisconnectGrace`, #494); a tournament match keeps it running and has no grace.
## Scope
1. Extract the room grace core (budget in `absenceOf`, stop/start, countdown) so both paths share it.
2. `disconnecting` of a seated player -> stop timer, emit `tmatch:interrupted {playerId,secondsLeft,timerSync}`; reconnect -> start, `tmatch:resumed {timerSync}`.
3. Budget out -> loss of that game for the disconnected player through `_handleTimeout`/`_endMatch`.
4. Client: stop/start the local countdown, opponent banner reusing room strings.
## Don't
- No tournament snapshot/drain; no change to #558 between-games absence.
- No second budget implementation (consistency rule).
## Traps
- Room cancels with noScore; tournament must produce a winner (see features/tournament-disconnect-grace/planning.md).
- A user can sit in several live matches: key grace by pairingId + userId, not userId alone.
- Slots are colour-keyed (#565): pause/resume must not touch them.
## Done when
- Backend + jsdom tests, real-browser pass (drop a socket mid-game: clock freezes both sides, resumes, budget-out loses).

## Result
- Core: `server/socket/disconnect-grace-core.js` (`absenceOf`, `graceBudgetMs`, `spendGraceBudget`); room's
  `startDisconnectGrace`/`cancelDisconnectGrace` now call it (DisconnectHandler tests unchanged, 34 pass).
- Server: `disconnect` of a player's last socket -> `_startGrace` (timer.stop, `tmatch:interrupted`); `resyncOnConnect`
  -> `_resumeGrace` before `tmatch:init` (timer.start unless another seat is still away, `tmatch:resumed` to others);
  budget out -> `_handleTimeout` -> `_endMatch`. Map `tournamentGraceTimers` keyed `pairingId:userId`, cleared in
  `_endMatch`/`forceCancelMatch`, timeout also checks the engine (series reuses the pairingId). Draining: no grace.
  `tmatch:init` carries `disconnected[]` (reload / late spectator).
- Deviation (planned, decision 4): budget out = loss with `reason: 'timeout'` (overlay "Hết thời gian"); no new
  reason, so replays/history/standings read it as a timeout.
- Client: `tmatch:interrupted/resumed` -> paused clock, board locked, room strings in chat (#387 wording split) +
  a `.gtoast` in `#away-prompt-area` while someone is away (phone: chat sheet closed; unread badge counts the line).
- Tests: 10 server (TournamentMatchHandler.test.js #566 block), 4 jsdom (tournament-match-disconnect-grace-566);
  npm test 342 suites / 6145 pass; cache-bust OK.
- Real browser (worktree server :3101, temp DB): Bob's tab closed -> Alice sees line + clocks frozen 3 s; Bob back
  after ~10 s -> clocks moving, "Đối thủ đã kết nối lại"; Bob closed again -> "(51s)" budget, Alice wins after 51 s
  ("Bạn đã thắng! / Hết thời gian."); 0 console errors. Phone 390x844: toast under the actions, badge 1, clock frozen.
- Gap recorded: #567 (any page's socket resumes the clock; room resumes only from the room page).
