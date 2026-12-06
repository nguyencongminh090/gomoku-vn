# F569 — Tournament room: remove add time (xin time)
**Status:** ✅ DONE 2026-12-07 — removed `tmatch:request_time`/`time_accept`/`time_decline` (and `event-rate-limit` entry), removed `#btn-time`/`#time-prompt-area`, JS listeners, and 3-tile CSS span override; cache-bust OK, `npm test` green, Playwright desktop+mobile layout verified.
**Area:** `server/socket/handlers/TournamentMatchHandler.js`, `client/tournament-match.html`, `client/js/tournament-match.js`, `server/tests/TournamentMatchHandler.test.js`, `client/tests/tournament-match-*.test.js`
**From:** user request ("Topic: Tournament Room, feature. 1. Remove add time (xin time)"), 2026-12-07   **Depends:** —

## Problem
Tournament matches currently allow players to request bonus time (`tmatch:request_time`, auto-bonus + opponent-approved bonus, added in #57). Tournament rooms should enforce fixed clock rules with no add-time (`xin time`) feature.

## Scope
1. Remove `tmatch:request_time`, `tmatch:time_accept`, `tmatch:time_decline` handlers, `_timerSlotForUser`, and `_timeRequestsUsed`/`_timeRequestPending` match state from `server/socket/handlers/TournamentMatchHandler.js`.
2. Remove `#btn-time` and `#time-prompt-area` from `client/tournament-match.html`; verify `.game-controls` layout with the remaining 2 buttons (Draw, Resign).
3. Remove `btnTime`, `timeRequestPending`, `renderTimePrompt`, and `tmatch:time_offered`/`time_granted`/`time_declined` listeners from `client/js/tournament-match.js`; run `node scripts/cache-bust.js --write`.
4. Update `server/tests/TournamentMatchHandler.test.js` and `client/tests/tournament-match-*.test.js` (replace bonus-time tests with assertions that `tmatch:request_time` does not add time and `#btn-time` is absent).

## Don't
- Do not touch casual room add-time (`game:request_time`, `TimerManager.addTime`, `room.html`, `game-ui.js`, `config.TIME_REQUEST_*`).
- Do not touch tournament draw offer (`tmatch:draw_*`) or resign (`tmatch:resign`).

## Traps
- `client/js/tournament-match.js` binds `#btn-time` at module load; removing only the HTML element without the JS binding throws a `TypeError`.
- Existing jsdom tests under `client/tests/tournament-match-*.test.js` may query `#btn-time` or assert 3 action buttons.

## Why this way
Removing both server handlers and client UI prevents stale/crafted clients from mutating tournament clocks. Rejected UI-only hiding because server enforcement is required for competitive fairness. Knowledge notes: none.

## Done when
- `#btn-time` and `#time-prompt-area` removed from `client/tournament-match.html`; `tmatch:request_time`/`time_accept`/`time_decline` removed from `TournamentMatchHandler.js`.
- `npm test` green (including casual room `game:request_time` tests) and `node scripts/cache-bust.js` prints OK.
- Real-browser pass on tournament match page (desktop + mobile) confirms Draw/Resign controls render cleanly without `Xin time`.
