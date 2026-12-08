# 2026-12-08 11:44 — #573 Control jumps between series games

## Prompt
Review finding 6: `_endMatch` clears the board after each game and `startMatch` gives control to the oldest tab, ignoring an earlier "Play here".

## Root cause
Control state was tied to one game, while players stay on the match page for the whole series.

## Fix
- `TournamentMatchHandler._endMatch`: clear only when the series is over. `startMatch`: settle control first, then tell each tab once.
- New `releasePairing`, called by TournamentHandler on `pairing_changed` to a terminal state: a series can end between games (walkover, cancel) with no live match to tear down. It does nothing while a game is live, or a view-only tab could act.

## Verification
- `server/tests/multi-tab.test.js`: "control across the games of a tournament series" (4 cases); `TournamentHandler.test.js`: every pairing state. No real-browser pass of a multi-game series.
- `npm test` 350 suites / 6,316 tests; e2e `session-eviction` + `room-attachment` 6/6 (Chromium, throwaway DB). Branch `feature/573-same-session-multi-tab`, not committed.
