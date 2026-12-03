# F538 — Tournament list summary: schedule, time control, rule, champion
**Status:** ✅ DONE 2026-12-03 — `listTournaments` adds the 8 ruleSet fields + `champion` (`_listChampion`); a shared rank 1 (team draw / tied standings) → `champion: null` (deviation: spec did not cover ties). Tests: 4 in TournamentManager.test.js + team champion/tie in club-team-tournament.test.js; `npm test` 5657 green.
**Area:** server/managers/tournament/TournamentManager.js (`listTournaments`), server/tests/TournamentManager.test.js
**From:** features/tournaments-redesign (M4 Hành trình chosen 2026-12-03); owner: backend item first, UI (#539) next   **Depends:** —

## Problem
The M4 list groups tournaments by day and shows start date, registration close, time control, rule and the
champion of finished ones. `listTournaments()` returns none of these (they exist only in `tournament:detail`).
## Scope
1. Add to each list summary: `startsAt`, `registrationClosesAt`, `endsAt` (ruleSet dates, null when unset),
   `timerSeconds`, `timerIncrementSeconds`, `timerMode`, `winningRule`, `boardSize`.
2. `champion: { name, userId } | null` for `completed` tournaments (entry with `finalRank === 1`; team format: the
   winning team/club name).
3. Unit tests: fields present, null-safe on an old ruleSet without dates, champion only when completed.
## Don't
- No `description` column / migration (owner did not pick it; record separately if wanted).
- No client changes (that is #539). No change to `entryUserIds` or existing field names.
## Traps
- `_diffTournamentList` JSON-compares each summary: only add fields that are stable between ticks (no `Date.now()`
  derived values), or every debounce tick re-sends the whole list.
- `/api/home` (`tournamentsOf`) also calls `listTournaments`; check its tests still pass.
## Done when
- `npx jest server/tests/TournamentManager.test.js` green incl. the new cases; full `npm test` green.
