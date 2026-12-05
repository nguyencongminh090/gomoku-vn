# 2026-12-05 23:04 — #554 Open RR: no-show at the agreed time decided only at the end date
## Prompt
"do #554" — rules chosen by the user: grace 30 min; nobody checked in -> void 0-0 at once (no replay).
## Root cause
Nothing acted on `agreedTime`; the sweep tracked only `pairing.deadline`, which for open RR is the
end date (#550). A checked-in player waited weeks for the walkover.
## Fix
- config.RR_OPEN_AGREED_TIME_GRACE_MS = 30 min (env override).
- TournamentManager._trackPairingDeadline: sweep watches min(deadline, agreedTime + grace) when
  _agreedTimeNoShowAt applies (open RR, Ready, agreedTime set, never started, no games).
  Called on confirm time, organizer resolve, approved reschedule (re-tracks new time), reload.
- _handlePairingDeadline: past agreedTime + grace -> _resolveAgreedTimeNoShow: one ready ->
  _forfeitPairing 'walkover'; none -> DoubleNoShow { reason: 'noshow_agreed_time' }, nothing
  recorded, _advanceIfRoundComplete. Otherwise the old deadline path (incl. #553) is unchanged.
- Pair deadline unchanged (end date). Swiss / DE / Team / legacy round RR unchanged.
- Mid-series Ready (startNextGame keeps the old agreedTime) and a game interrupted by a restart
  (Ready with startedAt) are excluded via startedAt/games.
## Verification
- rr-open-schedule.test.js (#554 block, 8 tests): tracking, walkover at grace (not 1 ms before),
  void 0-0 + completes, reschedule re-track, organizer resolve, mid-series untouched, reload keeps
  trigger, legacy round mode unchanged. 6 fail without the fix. Full npm test 6004/6004.
## Known limits
- readyPlayers is not persisted: a restart between a check-in and agreedTime + grace turns that
  walkover into a void (same class as #555).
- tournament-detail.js W/D/L tally counts any DoubleNoShow as a draw (pre-existing, see #553).
- Client shows no label for reason noshow_agreed_time (none for end_date either).
