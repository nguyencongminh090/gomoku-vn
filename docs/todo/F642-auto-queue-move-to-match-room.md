# F642 — Tournament auto-pairing: move paired players straight to the match room
**Status:** ✅ DONE 2026-12-13 — branch feature/auto-queue-match-room (uncommitted). Evidence: server/tests/tournament-auto-queue-waiting.test.js (15), client-v2/tests/{tournament-match,assigned-match-url}.test.*, e2e/tournament-auto-queue-direct.spec.ts (2 Chromium specs, isolated DB, incl. phone, detail page, casual banner, auto-next); npm test 4726 + vitest 488 green; cache-bust OK. Not verified: Firefox/WebKit.
**Area:** server/managers/tournament/{TournamentManager,PairingLifecycle}.js, server/socket/handlers/{TournamentHandler,TournamentMatchHandler}.js, client-v2/src/{tmatch-store.ts,pages/tournament-match.tsx,pages/tournament.tsx,shared/js/session.js,shared/js/socket-client.js,shared/js/i18n.js}
**From:** user 2026-12-13 ("Ở giải đấu tự động xếp trận, hệ thống chuyển người chơi (đang có mặt ở bất kỳ đâu trên website vào trang Room Tournament). Mục đích: giảm thao tác cho các kỳ thủ khi tham gia giải đấu.")   **Depends:** F561, F562, F597

## Problem
In `autoQueue` tournaments (F561), `tournament:match_assigned` redirects players from anywhere on the site to `/tournament?id=…&ready=…`, forcing a tournament-page stopover + Ready/start click before entering `/tournament-match` (because `tmatch:subscribe` currently rejects `Ready` pairings with `NO_ACTIVE_MATCH`). This adds extra steps for players.

## Scope
1. Redirect target for `autoQueue` assignments: send paired players directly to `/tournament-match?tournamentId=…&pairingId=…` from any website route (via v2's persistent socket `tmatch-store.ts` `assignmentHandler`, `session.js` `assignedMatchUrl`, and `/api/presence` fallback).
2. `TournamentMatchHandler` (`tmatch:subscribe` + `resyncOnConnect`): accept an `autoQueue` pairing in `Ready` state instead of emitting `NO_ACTIVE_MATCH`; auto-check-in the arriving participant (via `TournamentManager.checkIn`) and emit a waiting state (`noShowAt`, opponent info) until the opponent arrives, at which point `pairing_ready` -> `startMatch()` emits `tmatch:init` automatically with zero clicks.
3. `tournament-match.tsx` / `tmatch-store.ts`: render a pre-game waiting state ("Waiting for opponent…" + countdown to `noShowAt`) while `Ready`, seamlessly transitioning into the live board on `tmatch:init`; handle no-show walkover / withdrawal cleanly while waiting.
4. Confirm edge-case policy before coding: keep players on a live/just-finished tournament match (`nextAssignment` on result overlay, `tmatch-store.ts:644`), and confirm behaviour if a player is mid-game in a casual `/room` or entering mid-series game 2+.
5. Update toast copy (`tournaments.match_assigned_toast` no longer tells players to press Ready) and keep multi-tab dedupe (`pickPreferredSocket` + `assignedMatchUrl`).

## Decisions (user 2026-12-13, Scope 4)
- Seated in a live casual `/room` game: stay there; show a persistent notice with "Vào trận" + no-show countdown.
- Leaving the waiting page (last tab / disconnect): un-ready at once; coming back re-checks in.
- Series game 2+: keep the explicit Ready button (no change).
- Result overlay with a next assignment: auto-move to the new match room after ~10 s.
- Follows from decision 2 (changes #555 for auto-queue only): at the no-show, a player who stayed on the waiting page beats one who came and left (`pairing.leftWaiting`, in memory); if everyone present left, the visit still counts (one -> walkover, two -> double no-show).

## Don't
- Don't change `scheduled` (appointment-mode) tournaments; they still use `/tournament?id=…&ready=…` check-in.
- Don't skip `Ready` straight into `InProgress` on `autoAssign`: creating a `GameEngine` while a player is offline would burn `#566` mid-game grace instead of `#554/#555` check-in no-show + B241 auto-withdraw.
- Don't modify `TimerManager` or casual `room-socket`.

## Traps
- `tmatch:subscribe` currently returns `NO_ACTIVE_MATCH` whenever `tournamentGameMap.get(pairingId)` is absent; spectators and `scheduled` `Ready` pairings must still behave properly.
- `session.js` `assignedMatchUrl` returns `tournament.html?id=…&ready=…` (used both as truthy dedupe guard in v2 and as fallback URL); check all callers/tests (`socket-client.js`, `#562` presence tests).
- Leaving `/tournament-match` while waiting in `Ready` (`tmatch:unsubscribe` / disconnect): un-ready the departed player (or guard check-in) so a player who left doesn't trigger `startMatch()` into an empty board.
- Any edit under `client-v2/src/shared/` requires `node scripts/cache-bust.js --write`.

## Why this way
Hosting `Ready` waiting + auto-check-in inside `/tournament-match` delivers a zero-click jump straight into the playing room from any page while preserving `#554` no-show, `#555` check-in TTL, `#566/#567` disconnect grace, hydrate re-anchor, and B241 auto-withdraw. Rejected: starting `InProgress` on `autoAssign` (conflates offline no-show with mid-game disconnect grace). Knowledge: `docs/knowledge/pattern-state.md`, `docs/knowledge/presence-and-abandonment.md`.

## Done when
- Backend tests: `autoQueue` `Ready` pairing allows participant `tmatch:subscribe`, auto-checks-in, starts match on 2nd player arrival, handles leave-while-waiting and single/double no-show without breaking `scheduled` mode.
- Client jsdom tests: `tournament:match_assigned` from any route navigates directly to `/tournament-match`, shows waiting state, enters live play on `tmatch:init`, preserves result-overlay `nextAssignment` and multi-tab dedupe.
- Full `npm test` green + real-browser 2-player pass (from lobby/rankings/tournament pages into live auto-queue match with 0 clicks).
