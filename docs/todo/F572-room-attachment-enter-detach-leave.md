# F572 — Room attachment: explicit enter/detach/leave, absence per room
**Status:** OPEN
**Area:** `server/socket/SocketHandler.js`, `server/socket/state.js`, `server/socket/handlers/{DisconnectHandler,RoomHandler,LobbyHandler,TournamentMatchHandler}.js`, `client/js/{room-socket,socket-client,tournament-match}.js`
**From:** features/v2-architecture (Owner Decision 2), 2026-12-07   **Depends:** —

## Problem
Presence in a game is inferred from "does this user have any socket?". `DisconnectHandler.handleDisconnect` and the `disconnect` listener in `TournamentMatchHandler` skip the grace when another socket exists. With several tabs, or an SPA that keeps its socket across pages, a player who left the board would look present.

## Scope
1. Track which sockets are attached to which room/match (one source in `state.js`, next to the user → sockets index).
2. Events: enter (attach), detach (page left, socket alive → same grace as a drop), leave (existing `room:leave`, immediate). Same model for `tmatch`, which has subscribe but no unsubscribe event.
3. Disconnect and detach both ask "any other socket attached to THIS room?" and share one code path into the existing grace rules.
4. Only an attached socket resumes a game or cancels its grace.
5. Clients that never send the new events (open v1 tabs) keep today's behaviour.

## Don't
- Allow several tabs yet (F573). Change grace lengths, rated absence budget, abandonment or outage rules.

## Traps
- On connect, `SocketHandler` cancels the empty-room and spectator graces, joins the user's existing room and emits `room:joined`, whatever the page. `roomPage` / `roomId` in the handshake auth (#373, #422) are partial versions of attachment: replace them, do not add a third.
- `noteDrop` (outage detection) counts real drops only; a detach must not count as one.
- Graceful drain (F525) and reconnect (`auth.reconnect`, #367) must re-attach. Clock code touched → `.claude/rules/diagnostic-page-sync.md`.

## Why this way
Owner decision 2026-12-07: leaving the game page counts as absent. Rejected: user-level check (hides absence once tabs exist). Notes: none yet; check `docs/knowledge/INDEX.md` at pickup.

## Done when
- Tests: game socket closed while a non-attached socket lives → grace starts (rated, casual, tournament); detach = same grace; re-enter resumes; old client unchanged.
- `npm test` green and a real-browser pass with two players.
