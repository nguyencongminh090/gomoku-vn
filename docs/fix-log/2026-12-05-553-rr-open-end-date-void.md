# 2026-12-05 22:08 — #553 Open RR: end-date double no-show replays past the end
## Prompt
"do #553" — rule chosen by the user: at/after the end date a double no-show is void 0-0 (no replay).
## Root cause
_handlePairingDeadline treated every DoubleNoShow as void_replay; after the open round robin's end
_createReplayPairing fell back to now + schedulingWindowMs, so the tournament could run up to
NO_SHOW_REPLAY_CAP x window past its end date (kept by #550 as "existing deadline rules").
## Fix
- TournamentManager._handlePairingDeadline: open RR and now >= _openRoundRobinDeadline -> stays
  DoubleNoShow, result { winnerEntryId: null, reason: 'end_date' }, no replay, no completedPairings
  entry, _advanceIfRoundComplete (completes when everything else is terminal). Checked before the cap.
- Same rule with no end day (computed open deadline). Swiss / DE / Team / legacy round RR untouched.
- Branch fix/rr-open-end-noshow off dev (#550 not on main).
## Verification
- rr-open-schedule.test.js: end-date double no-show is void, tournament completes on time, standings
  give the void pair no points; a replay still open at the end is void too; no-end-day variant.
  All 3 fail with the fix reverted. Full npm test 5996/5996.
- Not changed: tournament-detail.js W/D/L tally counts any DoubleNoShow as a draw (pre-existing).
