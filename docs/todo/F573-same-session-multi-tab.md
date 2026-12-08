# F573 — Several tabs of one browser session without kicking each other
**Status:** ✅ DONE 2026-12-08 (branch `feature/573-same-session-multi-tab`, not merged)
**Area:** `server/socket/SocketHandler.js`, `server/socket/state.js`, `server/presence/`, `server/socket/handlers/PrivateChatHandler.js`, `server/managers/AdminUserService.js`, `client/js/socket-client.js`, i18n
**From:** features/v2-architecture (Owner Decision 2), 2026-12-07   **Depends:** F572

## Problem
`sessions` holds one socket per user. Any second connection that is not a reconnect sends `session:kicked` to the first, which goes to `login.html`, even for two tabs of the same browser. An SPA with a socket on every page would kick players out of their game.

## Scope
1. Same `sessionId` → keep both sockets, with a cap per session (proposal: 5; define what happens at the cap). Different `sessionId` → evict and revoke as today, for ALL sockets of the old session.
2. Move every `sessions.get/has/delete` user to the multi-socket index: online list, away state, DM, notifications, challenge seating, admin lock, presence.
3. One controlling tab per game; another tab on it is view-only with a "play here" takeover. The server enforces it, not only the UI.
4. Notifications/DMs reach all tabs; sound and `tournament:match_assigned` redirect happen in one tab.

## Don't
- Weaken eviction of another device (#68). Open sockets on v1 platform pages. Remove the #562 poll.

## Traps
- Offline = last socket gone, not any socket gone; away = all tabs away.
- `ChallengeService.onSeated` and the connect path emit `room:joined`, which sends a page into the room: a second lobby tab must not be dragged along.
- Account lock and logout must close every socket of the user/session.
- Rate limits are per socket: several tabs multiply them. Check the flood and capacity limits.
- Guests: confirm two guest tabs share one `sessionId`.
- `LeaseManager` replaces a lease for the same user + purpose: a second tab would silently take the engine.

## Why this way
Owner decision 2026-12-07. Rejected: sockets only on lobby/room/tournament (a second lobby tab still kicks the game); one socket shared through SharedWorker (more complex, mobile support unchecked).

## Done when
- Tests: same session → both live; other session → all old sockets kicked and revoked; takeover; DM to all tabs; offline only after the last tab; lock closes all.
- `e2e/session-eviction.spec.ts` still green, plus a two-tab case; `npm test` and a real-browser pass.

## Result
- Replaced single-socket `state.sessions` with `_userSockets` / `_sessionSockets` / `_awaySockets` (`MAX_SOCKETS_PER_SESSION = 5`). Same `sessionId` (members & guests) stays live up to cap (`session:tab_limit` / `TOO_MANY_TABS`); same-tab reconnect uses in-memory `auth.clientId` (not `sessionStorage`, which Duplicate Tab clones) and tracks the new socket before firing old-socket disconnects; foreign `sessionId` revokes & kicks ALL old sockets even if `auth.reconnect` is forged. Grounded in `docs/knowledge/{auth-session-oauth,presence-and-abandonment,realtime-reliability-resync,i18n-and-server-message-codes}.md`.
- Added `server/socket/game-control.js` (one controlling tab per room/tmatch per player; `NOT_CONTROLLING_TAB` enforced server-side; `room:take_control` / `tmatch:take_control`; auto-promote on close/detach; view-only `room:leave` detaches without forfeiting). Client shows `.gtoast` view-only banner + "Play here" button (VI/EN) and silences non-controlling game audio.
- Presence: away = all tabs away; offline = last socket gone. Lobby tab on connect no longer hijacked when another tab is at the room; `ChallengeService.onSeated` and `tournament:match_assigned` pick one preferred tab (+ cross-tab dedup in `GvnSession.assignedMatchUrl`). DMs/notifications fan out to all tabs (`silent: true` on non-preferred sibling). Lock (`closeUserSockets`) and `POST /api/auth/logout` (`closeSessionSockets` → `session:logout`) close every socket.
- Shared per-session flood cap, per-user `#528` event buckets, per-user lobby query throttles, and per-user engine request limiter; `LeaseManager` refuses different socket on same `userId+purpose` (`ENGINE_LEASE_HELD`) unless `takeover: true`. No clock maths changed (`/diag` unaffected).
- Verified: `npm test` (350 suites / 6,262 tests, incl. `multi-tab.test.js`, `multi-tab-client.test.js`, `TournamentMatchHandler`, `engine-lease`, `engine-handler`, `auth-session-routes`), `node scripts/cache-bust.js` OK, real-Chromium Playwright pass (`e2e/session-eviction.spec.ts` + `e2e/room-attachment.spec.ts`, 6/6 green against throwaway DB).
- Review fixes 2026-12-08 (8 findings, `docs/fix-log/2026-12-08-573-*.md`): control returns to a tab that dropped and lasts across a series; a reopened tab is sent to the check-in again; logout/lock updates the online list; a flood cut hits only the flooding tab; DM sound and challenge redirect go to a page that handles them (`auth.page`), attaching/controlling when `onSeated` picks an existing `room.html` tab; expired `EngineHandler` request-limit windows pruned. `npm test` 350 suites / 6,318 tests, e2e 6/6. Left open: #575, #576.
