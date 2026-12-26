---
name: realtime-reliability-resync
description: Rules for socket connect/reconnect, tickets, grace periods, move ack+retry, watchdog resync, optimistic render, viewer presence and why connectionStateRecovery was rejected.
domain: gomoku-vn
tags: socket-io,reconnect,grace-period,ack-retry,watchdog,resync,presence
apply_when: "Before changing socket-client.js, room-store.ts / tmatch-store.ts, DisconnectHandler.js, game:move2 handling, room:joined/game:resync payloads, viewer/presence code, or considering socket.io connectionStateRecovery"
sources: "2026-08-02-todo-14-socket-client-js-bound-reconnect-attempt, 2026-08-04-todo-md-39-bao-cao-nguoi-dung-reconnect, 2026-08-14-todo-115-viewer-reconnect-unlimited, 2026-08-19-todo-131-socket-io-connect-timeout, 2026-08-19-todo-131-retune-timeout-12s, 2026-08-22-todo-145-socket-mo-som-trong-head, 2026-08-22-todo-146-touchsession-do-dong, 2026-08-22-todo-147-connectionstaterecovery-dieu-tra-dong, 2026-08-23-todo-149-dong-tripwire, 2026-08-24-todo-152-game-move-ack-retry-resync, 2026-08-24-todo-153-optimistic-render, 2026-08-26-todo-154-turn-watchdog-resync, 2026-08-27-todo-157-viewer-list-presence-dot, 2026-08-27-todo-158-lobby-usercount-ghost-viewers; 2026-11-22-434-sticky-long-polling, 2026-11-22-435-dead-socket-liveness, 2026-12-12-631-socket-ticket, 2026-12-19-653-review-ack-bell; TODO #14/#39/#115/#131/#145/#147/#149/#152/#153/#154/#157/#158"
last_reviewed: 2026-12-26
confidence: medium
---
# Realtime reliability and resync

## Why this note exists
Flaky links (lossy ISP, China/VPN) produced silent stuck states: lost moves, stale turns, ghost viewers. Each fix was a layer on a full-state `room:joined` rebuild; picking a heavier mechanism (`connectionStateRecovery`) was investigated and rejected after reading `node_modules`.

## Facts and rules
1. **`SocketClient` owns the reconnect loop** (`client-v2/src/shared/js/socket-client.js`): the Manager runs with `reconnection: false`, because every attempt needs a single-use ticket (#631). Three sources: the page's head for the first connection (`public/js/early-ticket.js`, #731); `session:ticket`, handed over the live socket, for ONE quick attempt 50-400 ms after a drop (`_resume`, #728); `POST /api/socket-ticket` for everything else (`_retry`, backoff counted from the start of the attempt that failed). Manager events such as `reconnect_attempt` never fire; `io.reconnection(false)` in a test stops nothing (#639): stub `_resume` and `_retry`. Hook `connect` / `disconnect` / `connect_error`.
2. Connect `timeout` is `12000` (was 20000, then 8000), set from a measured distribution (WS handshakes 1.9-7.9 s on a 16.7%-loss path; the direct route has its own shorter one). Retune only from measurements.
3. Do not touch transport order (`websocket` first, `tryAllTransports`) or `withCredentials` when tuning timeouts (`e2e/websocket-first-transport.spec.ts`). After a failed websocket handshake engine.io stays on polling; `_scheduleReupgrade` recovers it (#434).
4. One socket per document: v2 code uses `connect()` / `getClient()` from `client-v2/src/socket.ts` (over `SocketClient.shared()`), never `new SocketClient()`. `main.tsx` connects before the first render so the handshake overlaps the load. A silently dead TCP path still reads `connected` for ~40 s: anything the user must not lose is an acked emit (#435), always with a payload object (`wrappedOn` turns a bare callback into `{}`). The probe drops a dead path after 6 s without an answer on Cloudflare, 2.5 s on the direct route (#728); keep the two numbers apart.
5. Grace periods (`server/config.js`): `DISCONNECT_GRACE_MS` 60 s (player in an ongoing game), `EMPTY_ROOM_GRACE_MS` 20 s (sole occupant), `SPECTATOR_GRACE_MS` 30 s (seated player when game not ongoing). Maps are separate on purpose (`spectatorGraceTimers` in `state.js`).
6. Real viewers (`slot === null`) get no timeout: disconnect sets `presence = 'disconnected'` and broadcasts; `RoomManager.joinRoom()` treats "still in `room.users`" as a valid reconnect (#115, settled decision; do not reopen as cleanup).
7. Player status wording and dots: `presence-and-abandonment.md`. Lobby `userCount` in `RoomManager.listRooms()` excludes only `slot === null && presence === 'disconnected'`; seated players in grace still count (#158).
8. `game:move2` (positional array, `MovedCodec`; the object form `game:move` was removed in #634) is an ack call: `emitAck` with 5000 ms timeout, same `moveId` on one retry, then `game:resync` plus a message. Ack `{error}` is final, no retry, and is handled **even when a newer state has arrived** (#653). Server dedupes via `room._moveAcks` (cleared in `handleGameEnd`), re-sends the move only to the retrying socket; the broadcast `game:moved2` is emitted BEFORE the ack, so an ack ahead of the local board means a lost broadcast: resync at once.
9. `game:resync` replies with `buildRoomStatePayload(room)` (`state.js`), the same builder as `room:joined`. One state builder only.
10. Gap check in `game:moved2`: `moveCount === prev+1` apply; `<= prev` ignore; `> prev+1` `resync()` without applying. Full-state events reset the baseline (prevents infinite resync).
11. Optimistic render is a visual overlay `boardRenderer.setOptimisticStone()`, never written to `gameState.board`; ack error clears it.
12. Turn watchdog (`client-v2/src/turn-watchdog.ts`, used by `room-store.ts` and `tmatch-store.ts`) fires at a FRACTION (0.75) of the tracked clock, capped by `WAIT_CEILING_MS`, floor `WATCHDOG_FLOOR_MS` with doubling backoff. Arm only when it is not my turn. Fire past the deadline loses the race to your own timeout. Silent to the user. Move-confirm watchdog `MOVE_CONFIRM_TIMEOUT_MS` covers a lost broadcast after an ok ack. Rooms recover with `game:resync`; matches re-send `tmatch:subscribe` (full path), so `onInit` keeps the draw offer and opening preview of an unchanged position and a late `NO_ACTIVE_MATCH` leaves a shown result alone (#669). Viewers of a match arm no watchdog.
13. `connectionStateRecovery`: closed, not built (#147). With default `skipMiddlewares: true` a recovered socket skips `io.use()`, so `socket.user` is undefined and revoked sessions revive. Benefit ~0 because the `existingRoom` path already resends full state. Chat gap tracked separately (#150, not done).
14. Tripwire (#149): `touchSession` blocks ~5 s then `SQLITE_BUSY` if a second DB connection ever holds a write lock. The game process writes through one connection (`server/db/connection.js`); the allowed extras are the hourly PASSIVE checkpoint worker (`server/db/checkpoint.js`, #607) and the read-only integrity worker. Reread before adding another.

## Symptom -> real cause -> fix
| Symptom | Real cause | Fix |
|---|---|---|
| Reconnect code never runs | hooked on a Manager event | rule 1 |
| Game stuck, opponent moved | lost broadcast / stale state | gap check, watchdogs, `game:resync` |
| Watchdog fixed constant fires in 75% of games | median think time ~5 s, p99 ~50 s | fraction of tracked clock |
| Room card count too high | ghost viewers in `room.users.size` | filter in `listRooms()` |

## Verify before calling it fixed
- `npm test`; Playwright with `context.setOffline(true)` (see `playwright-e2e-safety`), asserting banner and recovery.
- Watchdog change: measure silence distribution from a READ-ONLY copy of the DB, not the live one.
- Test with opponent moving instantly: a watchdog must fire before the stuck player's own timeout.

## Do not use when
Pure clock display (see `server-client-clock-sync.md`) or broadcast volume (`broadcast-fanout-perf.md`).

## Related
- `slow-links-and-overload.md` (known solutions, lab numbers, what was ruled out), `be-realtime.md`, `server-client-clock-sync.md`, `broadcast-fanout-perf.md`
- TODO #14/#39/#115/#131/#145/#147/#149/#152/#153/#154/#157/#158; #150 open
