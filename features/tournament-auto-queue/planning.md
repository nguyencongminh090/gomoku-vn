# Tournament auto-queue — planning

Related: [user story](user_story.md) · [state](diagram/state-diagram-auto-queue.md) · [sequence](diagram/uml_diagram/sequence-auto-queue.md)
Status: **decisions locked 2026-12-06** (see Resolved decisions). Next: implement F561 on "implement".

## Resolved decisions (2026-12-06, user)
1. Grace after assignment = 10 min (`AUTO_QUEUE_GRACE_MS`, same as check-in TTL).
2. 2 consecutive no-shows (walkover lost or double no-show) -> auto-withdraw via B241 (remaining pairs forfeited).
3. Redirect to the match room on EVERY page (global `match_assigned` listener in the shared socket bootstrap).
4. No end date in auto mode, any format ("quá trình là tuyến tính"): form hides `endsAt`, server ignores it.
   RR-auto unassigned pairs keep only the existing fallback cap (start + window x (N-1)) as a safety net;
   the #553 end-date void does not apply.

## Core (all formats)
- `ruleSet.playMode` allowlisted in `_validateRuleSet` (else silently dropped); forced `'scheduled'` for team;
  client `readTournamentRuleSet` both branches. Predicate `_isAutoQueue(t)`.
- New `PairingLifecycle.autoAssign(pairing, now)`: `Negotiating -> Ready`, `agreedTime = now`. Everything
  downstream is reused: #555 check-in TTL + claim window (anchor = agreedTime), #554 no-show at
  agreedTime + grace, #559 unready, #558 between-games absence, B241 withdrawal.
- `_assignFree(t)` = one synchronous pass (single process, no race). Called from: start, every terminal
  transition (completion, walkover/forfeit, DoubleNoShow, withdrawal, replay creation) and after hydrate
  (after `_hydrateFormatState` self-heal). Queue is derived from persisted pairing states: nothing new persisted.
- Ordering only from persisted data so a restart picks the same pairs: last `endedAt` of the entry (oldest
  first = waited longest), then games played (fewest first), then seed.
- Emit `pairing_assigned` -> TournamentHandler sends `tournament:match_assigned` to both users; client
  goes to `tournament-match.html` (already has the Ready button for state Ready). Where: Q3.
- Double no-show at assignment: no replay (would loop). RR/Swiss -> `DoubleNoShow` void 0-0 (#554 path);
  DE -> higher seed advances (the existing B241 replay-cap rule, applied at once).

## Per format
| | When assigned | Free / order | Odd / bye | Match deadline |
|---|---|---|---|---|
| RR | start: all pairs created as open RR (`scheduleMode 'open'`, Negotiating, deadline = end); assigned whenever both sides free | free entries in the order above; for each, first free opponent with an unplayed pair, same order | no bye; a player with no free opponent waits | no-show = agreedTime(assignment) + grace; unassigned pairs: fallback cap only (decision 4) |
| Swiss | at round start (`_materializeRound`) every non-bye pairing at once; round gate unchanged | everyone is free at round start | existing swiss bye | same no-show; pairing deadline = existing window (outer cap) |
| DE | in `_syncDoubleElimPairings` when both players are known; both are always free (a DE entry has at most one open match) | bracket order | existing bracket byes | same no-show; same outer cap |

## Must differ from appointment mode
- `_agreedTimeNoShowAt`, `_liveGameConflict` gated on `_isOpenRoundRobin` -> `|| _isAutoQueue`.
- RR-auto keeps `_isOpenRoundRobin` true; still wanted: roundIndex null, completion. Not wanted: `endsAt`
  (ignored; deadline = fallback cap) and the TOURNAMENT_END_PASSED start check.
  `_scheduleConflict` becomes unreachable (report refused).
- `_handlePairingDeadline` double no-show branch: auto -> void/higher-seed, never `void_replay`.
- Swiss DoubleNoShow is not in `completedPairings`: both score 0 and can be re-paired later (accepted).
- Grace constant `AUTO_QUEUE_GRACE_MS` (Q1); claim window uses it instead of the RR grace in auto mode.

## Risks -> proposed decision
- Chained assignment (A finishes, instantly gets B): intended. Client shows the next match on the result overlay.
- Restart: `readyPlayers` not persisted (#555). Hydrate re-anchors an auto `Ready` pairing whose
  agreedTime + grace passed during downtime to `agreedTime = now` (persisted), so downtime is no one's no-show.
- Player offline mid-event: assigned again and again, each opponent waits the grace then gets a walkover.
  Mitigation: Q2.
- Clock sync: no change to TimerManager / room-socket / `/diag` (timer still created on both-ready);
  `diagnostic-page-sync` rule not triggered. If Q3 adds a countdown on tmatch it uses `serverNow()`.
- Tradeoff disclosure: create-form warning under the select + register confirm text + detail banner (i18n vi/en).

## Tests
- Backend (jest, new `server/tests/tournament-auto-queue.test.js`): ruleSet allowlist/team forcing; RR assign
  on start, chain after finish, odd waits, order stable across hydrate; Swiss round-start assignment + bye +
  round advance; DE assign on bracket sync, GF reset; no-show walkover / void / DE higher seed; restart
  re-anchor; report/confirm refused; one Ready per player; withdrawal mid-assignment; all existing suites green.
- jsdom: create-form select + warning; register warning; detail banner; `match_assigned` redirect.
- Real browser (isolated server, short grace via env): 4 players RR-auto + 4 players Swiss-auto, redirect,
  check-in, walkover on absence.

## Open questions
None (Q1-Q4 resolved above). Note for Q3: a player inside a live casual-room game is redirected too;
leaving that room follows the room's normal leave/disconnect rules (user accepted "every page").

## Sequencing (after "implement")
feature/tournament-auto-queue off dev: 1 core + RR -> 2 Swiss -> 3 DE -> 4 client form/warnings/redirect
(cache-bust) -> real-browser pass. One commit per part; no commit/merge without the user's word.
