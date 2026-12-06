# 2026-12-07 02:08 — #568 tmatch grace pause not enforced server-side + TimerManager sub-second carry
## Prompt
Do #568

## Root cause
1. `TournamentMatchHandler._startGrace` stopped the match timer and broadcast `tmatch:interrupted` (so the client locked the board), but `engine.status` remained `'ongoing'` and `onMove`, `tmatch:swap2_place`, and `tmatch:swap2_choice` never checked `tournamentGraceTimers`, allowing a tampered or racing client to play moves while the opponent was disconnected and the clock was stopped.
2. `TimerManager.stop()` cleared the 1 s `setInterval` without recording how many ms had already elapsed in the current tick, so resuming with `start()` restarted a full 1000 ms wait and dropped up to 999 ms per pause.

## Fix
- `server/socket/handlers/TournamentMatchHandler.js`: reject `onMove` (`tmatch:move2` / `tmatch:move`, after the idempotent `moveId` ack-replay check), `tmatch:swap2_place`, and `tmatch:swap2_choice` with `code: 'MATCH_INTERRUPTED'` whenever `_graceEntriesOf(payload.pairingId).length > 0`.
- `client/js/i18n.js`: add `err.match_interrupted` (vi + en) so `tournament-match.js`'s `t('err.' + code.toLowerCase())` renders a localized notice; bumped `?v=` via `node scripts/cache-bust.js --write`.
- `server/managers/TimerManager.js`: track `_running`, `_tickStartedAt`, `_carryMs`, and `_resumeTimeout`; `stop()` records elapsed ms in `[0, 999]`, `start()` schedules a one-shot timeout for `1000 - carry` ms before resuming the 1000 ms interval, and `getSync()` reflects the carried ms in `deadline` while the partial tick is pending. `/diag` tick interval, granularity, `timer-sync-core.js`, and mode are unchanged (checked against `.claude/rules/diagnostic-page-sync.md`).
- Left alone: grace budget rules (#566/#567) and non-tournament room grace (`DisconnectHandler`). Branch: `fix/568-tmatch-grace-pause` off `dev` (#566/#568 only exist on `dev`).

## Verification
- Added 2 tests in `server/tests/TournamentMatchHandler.test.js` (`MATCH_INTERRUPTED` on `tmatch:move2`, `tmatch:move`, `tmatch:swap2_place`, `tmatch:swap2_choice`, idempotent `moveId` replay during grace, and resume).
- Added 3 tests in `server/tests/TimerManager.test.js` (mid-second pause/resume + deadline, repeated pauses within one second, timeout on carried partial tick).
- `node scripts/cache-bust.js`: OK. `npm test`: 344 suites, 6178 tests passed.
- Not verified: real-browser manual walkthrough (server-side guard + pure timer math + existing client interrupted-state UI).
