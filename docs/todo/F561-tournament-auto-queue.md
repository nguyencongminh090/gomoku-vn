# F561 — Tournament auto-queue mode (server assigns matches, no appointment)
**Status:** IMPLEMENTED 2026-12-06 on feature/tournament-auto-queue (not merged) — jest + jsdom + real-browser pass green; open: redirect on socket-less pages (see Notes)
**Area:** server/managers/tournament/{TournamentManager,PairingLifecycle}.js, server/config.js, socket/handlers/TournamentHandler.js, client/js/{tournaments,tournament-detail,tournament-match}.js + i18n
**From:** user 2026-12-06, features/tournament-auto-queue   **Depends:** F550, F554, B555, F558, F559

## Problem
Every format needs players to agree a time (report/confirm). User wants an organizer option where the
server assigns matches to free players and sends them to the match room; players still start the game.
## Scope
1. `ruleSet.playMode` 'scheduled'|'autoQueue' (allowlist in `_validateRuleSet`, team forced 'scheduled').
2. `PairingLifecycle.autoAssign` (Negotiating -> Ready, agreedTime = now) + `_assignFree` pass on start,
   every terminal transition, hydrate.
3. Per format: RR (all pairs at start, assign when both free), Swiss (assign at round start), DE (assign on bracket sync).
4. No-show = agreedTime + grace via #554 path; no replay in auto mode (DE: higher seed advances).
5. Client: create-form select + tradeoff warning (end date hidden), register warning, detail banner, global `match_assigned` redirect.
6. 2 consecutive no-shows -> auto-withdraw (B241).
## Don't
- Reuse the name 'open' or touch `scheduleMode` semantics (#550).
- Change appointment-mode behaviour, the PairingLifecycle state set, TimerManager or room-socket.
- Use socket presence for "free" (#555 rejected it: drops on reload).
## Traps
- `_validateRuleSet` rebuilds `r`: a field not allowlisted is silently dropped.
- `_agreedTimeNoShowAt` / `_liveGameConflict` are gated on `_isOpenRoundRobin`: Swiss/DE-auto miss them.
- Double no-show in auto mode must not `void_replay` (re-assign loop).
- Downtime during restart must not turn into no-shows: re-anchor agreedTime on hydrate.
- Assignment order must come from persisted fields only, or a restart pairs differently.
## Why this way
Reuses check-in/no-show/absence via agreedTime = assignment time instead of a new timer. Rejected:
a separate queue table (state already derivable from pairing rows). Knowledge: docs/knowledge/pattern-state.md (transitions stay in PairingLifecycle).
## Done when
- jest `server/tests/tournament-auto-queue.test.js` (list in planning.md) + full `npm test` green.
- jsdom form/banner/redirect; real-browser pass RR-auto + Swiss-auto with 4 players.
## Notes (implementation, 2026-12-06)
- Redirect target is `tournament.html?id=..&ready=..`, not tournament-match.html: that page only serves a live
  game (Ready -> NO_ACTIVE_MATCH). The tournament page owns check-in and auto-enters the match. Once per pairing per tab.
- Chained assignment: the finished match page keeps its result overlay, which links to the next check-in.
- Hydrate re-anchors EVERY un-started auto Ready pairing (not only expired ones): check-ins are not persisted.
  A first game lost to a restart returns to Ready with startedAt cleared, so it gets a fresh grace.
- Decision 3 gap: platform pages (rankings, profile, social, clubs, puzzles, replay, settings, admin) open no
  socket, so no redirect there; the connect re-send catches it on the next socket page. User call pending.
