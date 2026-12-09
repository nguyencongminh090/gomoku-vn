# F597 — v2 SPA: Tournament & Tournament Match pages
**Status:** ✅ DONE 2026-12-10, code 9938bc76 on feature/v2-spa (not pushed)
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

## Result (2026-12-10)
- Ported tournament list (`/tournaments`) & detail (`/tournament?id=...`) across `tournament-core.ts`, `tournament-modals.tsx`, `tournament-bracket.tsx`, `pages/tournament.tsx` (Swiss, RR cross-table, DE bracket tree + wires/zoom/pager, Team roster/scoreboard, scheduling modals, check-in, auto-queue, organizer controls, games history).
- Ported tournament-match (`/tournament-match`) across `tmatch-kit.ts`, `tmatch-store.ts`, `pages/tournament-match.tsx` (imperative `BoardRenderer`, `RoomClock`, move list, absence countdown — 0 Preact re-renders per move/clock tick; F586 `page:set` `tournament`/`tmatch`; F572 SPA `tmatch:unsubscribe` detach + return banner; #568 pause lock; #558 series transitions; #570 audience chat isolation; #561 chained assignment).
- Evidence: Vitest 190/190 (`tournament-match.test.tsx` 14 + `tournament.test.tsx` 7), root `npm test` 6971/6971 (`v2-prototype.test.js` 73/73), `npm --prefix client-v2 run build` OK (`dist/shell.json` includes `tournament` & `tournament-match`), Chromium `node tools/v2-tournament-check.js` 19/19 OK with 0 console/page errors.
- Review 2026-12-10: leave-lock bypass + resign/draw blocked during grace pause fixed (uncommitted on feature/v2-spa) — [fix-log](../fix-log/2026-12-10-f597-review-leave-lock-pause-actions.md).
