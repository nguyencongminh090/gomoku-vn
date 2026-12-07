# F573 — Several tabs of one browser session without kicking each other
**Status:** OPEN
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
