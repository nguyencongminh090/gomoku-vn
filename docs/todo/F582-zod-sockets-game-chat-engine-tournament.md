# F582 — Zod boundaries + `checkJs`: game, chat, engine & tournament sockets
**Status:** ✅ DONE 2026-12-09 (branch `feature/582-zod-game-chat-engine-tournament`, uncommitted)
**Area:** `server/contracts/{game,chat,engine,tournament}.js`, `server/socket/handlers/{GameHandler,ChatHandler,PrivateChatHandler,EngineHandler,TournamentHandler,TournamentMatchHandler}.js`
**From:** [F579](F579-zod-boundaries-checkjs.md), 2026-12-08   **Depends:** F579

## Problem
Game (non-move2), chat, DM socket, Rapfi engine, tournament, and tournament-match listeners (53 listeners total across 6 handlers) still validate ad-hoc or not at all.

## Scope
1. Add pure Zod contract modules `server/contracts/{game,chat,engine,tournament}.js` with `z.infer` JSDoc `@typedef`s.
2. Wire `onValidated(socket, event, schema, handler)` across:
   - `ChatHandler.js` (2) and `PrivateChatHandler.js` (1)
   - `EngineHandler.js` (6)
   - `GameHandler.js` (non-hot-path events: undo, draw, resign, swap2, resync, etc.)
   - `TournamentHandler.js` (13) and `TournamentMatchHandler.js` (16, incl. F572 `tmatch:subscribe`/`tmatch:unsubscribe` and `tmatch:take_control`)
3. Opt each touched handler and contract module into `// @ts-check` (split into sub-PRs/commits per handler if large).

## Don't
- Do NOT reject a payload/query accepted today (F579 lesson: first cut 400'd `page=abc`/`2abc`/duplicate keys, reverted in 37f5a100). The schema reproduces current coercion/fallback (`parseInt || default`, enum-or-default, string-or-''); a new rejection is listed in Result, not shipped.
- Do NOT wrap `game:move2` / `game:moved2` (#522 binary codec, #167 latency path) in Zod.
- Do NOT touch `SocketHandler.js` lifecycle listeners (`disconnect`, `error`, `net:ping`) or `diag-namespace.js` without following `.claude/rules/diagnostic-page-sync.md`.
- Do NOT change any wire error code or chat escaping behaviour relied on by existing tests/clients.

## Traps
- Zod 4: an absent key fails a bare `z.unknown()`/`z.any()` field with `nonoptional` → use `.optional().transform(…)` (see `server/contracts/rankings.js`).
- `GameHandler` / `TournamentMatchHandler` clock code is coupled to `/diag` → check `.claude/rules/diagnostic-page-sync.md` if touching timer sync fields.
- `ack` may be undefined on legacy clients; `onValidated` handles missing ack safely.

## Why this way
Follows F579 pattern while keeping the move hot path zero-overhead. Knowledge: `docs/knowledge/i18n-and-server-message-codes.md`, `docs/knowledge/realtime-reliability-resync.md`.

## Done when
- For each event/route, a regression case asserting a malformed-but-accepted-today input still gets today's result (not 400 / `bad_payload`).
- `npm run typecheck` and `npm test` green.
- Jest tests verify valid/invalid payloads (`bad_payload` ack + missing-ack safe) for every wrapped event.

## Result (2026-12-09)
- `server/contracts/{common-game,game,chat,engine,tournament}.js`: lenient normalising schemas (`lenientObject(keys)` copies named fields verbatim, `noPayloadSchema` for no-arg events) so no payload accepted before is rejected; handlers keep their own checks + wire codes.
- Wired via `onValidated`: Chat 2, PrivateChat 1, Engine 5 (+`disconnect` untouched), Game 13 non-move, Tournament 13+pairing actions, TournamentMatch (subscribe, unsubscribe, take_control, chat, swap2 x2, resign, draw x3, live_matches x2). `game:move/move2`, `tmatch:move/move2`, lifecycle listeners untouched.
- `// @ts-check` + `npm run typecheck` (0 errors) on every touched handler (Chat, PrivateChat, Engine, Game, Tournament, TournamentMatch) and all contracts. Game/TournamentMatch needed JSDoc-only typedef fixes (no runtime change): `server/types/socket.d.ts` (socket.user/_evicted), `game-control.js` param types, `tournamentState.js` match ctx, `GameEngine`/`TimerManager`/`RatingService` option types, `any` casts for `room`/`engine.ranked`.
- Tests: `contracts-f582-schemas`, `socket-f582-chat-engine`, `socket-f582-game-tournament` (odd payloads, missing ack, wire codes, strict-schema `bad_payload` helper case).
