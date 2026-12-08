# F581 — Zod boundaries + `checkJs`: lobby, match & remaining room sockets
**Status:** OPEN
**Area:** `server/contracts/{lobby,room,match}.js`, `server/socket/handlers/{LobbyHandler,RoomHandler,MatchHandler}.js`, `server/socket/home-feed.js`
**From:** [F579](F579-zod-boundaries-checkjs.md), 2026-12-08   **Depends:** F579

## Problem
F579 wired Zod + `// @ts-check` for `RoomHandler` lifecycle events (`room:leave`, `room:detach`, `room:take_control`). The remaining room/lobby/match/home-feed socket listeners (18 total) still parse payloads ad-hoc.

## Scope
1. Extend `server/contracts/room.js` and add `server/contracts/{lobby,match}.js` (pure Zod schemas + `/** @typedef {import('zod').infer<typeof X>} T */`, no Node/Socket.io imports so the v2 SPA can import them).
2. Wire `onValidated(socket, event, schema, handler)` (from `server/contracts/socket.js`) on:
   - `LobbyHandler.js`: `lobby:subscribe`, `lobby:unsubscribe`, `lobby:online_query`, `lobby:rooms_query`, `room:create`, `room:join` (F572 enter)
   - `RoomHandler.js`: `room:sit`, `room:stand`, `room:presence`, `presence:set`, `room:settings`, `room:ready`, `room:kick`
   - `MatchHandler.js` (3 listeners) and `home-feed.js` (2 listeners)
3. Opt `LobbyHandler.js`, `MatchHandler.js`, `home-feed.js`, and new contract files into `// @ts-check`.

## Don't
- Do NOT reject a payload/query accepted today (F579 lesson: first cut 400'd `page=abc`/`2abc`/duplicate keys, reverted in 37f5a100). The schema reproduces current coercion/fallback (`parseInt || default`, enum-or-default, string-or-''); a new rejection is listed in Result, not shipped.
- Do NOT break existing `room:error` codes (`MISSING_ROOM_ID`, `MISSING_USER_INFO`, `INVALID_SEAT`, etc.) or fallback shapes asserted by `LobbyHandler.test.js` (`lobby:subscribe` / `lobby:online_query` / `lobby:rooms_query` treat null/primitive as `{}`). List any strict rejection that would change today's behaviour instead of shipping it silently.

## Traps
- Zod 4: an absent key fails a bare `z.unknown()`/`z.any()` field with `nonoptional` → use `.optional().transform(…)` (see `server/contracts/rankings.js`).
- `SocketHandler.js` wraps `socket.on` and coerces primitive/null first args to `{}` before listeners run; test both unit (direct handler) and real Socket.IO paths.
- `ack` may be undefined (pre-#152 clients); `onValidated` guards it automatically.

## Why this way
Follows the F579 pattern (per-file `// @ts-check`, pure `server/contracts/*.js`, `onValidated` helper). Knowledge: `docs/knowledge/i18n-and-server-message-codes.md`.

## Done when
- For each event/route, a regression case asserting a malformed-but-accepted-today input still gets today's result (not 400 / `bad_payload`).
- `npm run typecheck` and `npm test` green.
- Jest tests cover valid/invalid payloads (`bad_payload` ack + missing-ack drop) and preserve existing `LobbyHandler` / `RoomHandler` error codes.
