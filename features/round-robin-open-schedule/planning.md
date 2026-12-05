# Round Robin open schedule — planning

Related: [user story](user_story.md) · [state](diagram/state-diagram-rr-open-schedule.md) · [sequence](diagram/uml_diagram/sequence-rr-open-schedule.md)
Status: **decisions locked 2026-12-05** (see Resolved decisions). Next: implement F550.

## Current code (2026-12-05)
- `pairing/roundRobin.js#generateAllRounds` = circle method, odd N gets a bye per round.
- `TournamentManager.startTournament` materializes only `allRounds[0]`; `_advanceIfRoundComplete` gates the next round on ALL current pairings terminal.
- Each pairing: `deadline = now + ruleSet.schedulingWindowMs` (`_createAndRegisterPairing`), swept by `tournamentState.trackDeadline` -> walkover / double no-show.
- Restore from DB (`~L296`) rebuilds `allRounds` + `currentRoundIndex`; client shows "Vòng X" (`tournament-detail.js` L483, L702, L879) and sorts my matches by round.
- Withdrawal (B241) is applied when a later round is materialized.

## Open questions
1. **Deadline.** With all pairs created at t0, a per-pair `now + schedulingWindowMs` gives N-1 matches the same short deadline. Options: (a) one tournament end time set by organizer, every pair's deadline = that time (recommended); (b) deadline = t0 + window x (N-1); (c) keep per-pair window, starting at first proposal.
2. **Overlapping agreed times** with two opponents: (a) allow, only block simultaneous live games (recommended); (b) refuse a time within X min of another Ready match.
3. **Byes:** drop them (recommended; every player had exactly one, so order is unchanged but totals drop 1 point). OK?
4. **Running RR tournaments at deploy:** (a) keep round mode for them via a `scheduleMode` flag (recommended); (b) materialize remaining rounds at once.
5. **Mode choice:** open schedule replaces round mode for all new RR (recommended), or organizer picks per tournament?

## Sequencing
1. User answers 1-5. 2. Server: generate all pairs, single synthetic round row (like DE), completion = all terminal, withdrawal resolves all pending pairs, live-game guard. 3. Client: drop round labels/grouping for RR, list my matches by state/time. 4. Tests (jest + jsdom) + real-browser pass.

## Resolved decisions (2026-12-05, user)
1. **Deadline = organizer's tournament window.** Organizer sets start + end date. At end: pairs not yet started are resolved by the existing deadline rules (walkover / double no-show / overdue -> organizer); a game already InProgress may finish.
2. **Overlapping times are refused.** Proposing/confirming a time that clashes with another of the player's Ready/Reported matches returns a conflict error; players reschedule themselves.
3. **No byes.** Open schedule pairs everyone once; nothing sits out. (The old circle-method "bye" was only a rest round, wrongly scored 1 point.)
4. **Running round-mode RR tournaments keep round mode** until they finish (`scheduleMode` on restore).
5. **Open schedule replaces round mode** for every new RR tournament; no organizer option.
6. **Clash window (2026-12-05):** estimated match length = 2 x main time + increment x estimated moves; two matches clash if their [time, time+length] intervals overlap.
