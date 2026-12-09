# F597 — v2 SPA: Tournament & Tournament Match pages
**Status:** OPEN
**Area:** `client-v2/src/pages/tournament.tsx`, `client-v2/src/pages/tournament-match.tsx`, `client-v2/src/router.ts`, `server/v2/shell.js`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F591, F592

## Problem
`tournament.html` and `tournament-match.html` are not yet ported to `client-v2`. Tournament matches carry strict clock, series, check-in, pause, absence, and audience-chat isolation rules.

## Scope
1. Port `tournament.html`: tournament list/detail, registration, brackets/standings (Swiss, RR, double-elim, team), scheduling, check-in, auto-queue, and organizer controls.
2. Port `tournament-match.html`: live match board/clock (imperative, outside Preact render loop), series progression, pause/enforce, absence timers, and audience-chat isolation from players (F570).
3. Add Vitest tests for tournament-match state + real-browser pass covering check-in, live play, route leave/rejoin, and spectator chat isolation.

## Don't
- Do NOT regress tournament pause enforcement (#568), series absence (#558), or audience chat hiding (#570).
- Do NOT render clock ticks or board stones inside Preact components.

## Traps
- Leaving `tournament-match` route via SPA nav must trigger room `detach` (F572) and count toward tournament absence grace (#566).
- `page:set` (F586) must reflect tournament match page properly.

## Why this way
Separated from regular Room (F591) because tournament-match adds series/check-in/pause/organizer semantics on top of live play.

## Done when
- Full parity with `tournament.html` and `tournament-match.html`; Vitest + `npm test` + real-browser pass green.
