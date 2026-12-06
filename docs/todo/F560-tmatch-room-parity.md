# F560 — Tournament match room: same move path as the normal room
**Status:** ✅ DONE 2026-12-06 — dev 2186cb08 (not pushed/prod); prod click-latency measure left as optional follow-up
**Area:** server/socket/handlers/TournamentMatchHandler.js, client/js/tournament-match.js, client/js/moved-codec.js (reuse)
**From:** user 2026-12-06 "phòng giải đấu lag, không mượt như room thường; làm giống cơ chế Room (direct, tối ưu transfer)"   **Depends:** #522, #415

## Problem
Prod measured (2026-12-06): server CPU 1%, tournament DB 0.03 MB, API 2 ms on the box; delay is the CF-tunnel leg.
The normal room hides it (optimistic stone + ack/retry + compact frames); the tournament room waits one full
round trip per click and sends a verbose frame.
`direct` socket route needs no work: `tournament-match.js` already uses the shared `SocketClient` and every HTML nav sets the cookie.

## Scope
1. `tmatch:move2` `[x,y,moveId,crtt?]` + ack `{ok,moveCount}` / `{error,code}`; moveId idempotency per match (retry replays).
2. `tmatch:moved2` = `MovedCodec.encode` (drops tournamentId/pairingId/nextTurn/timer dup); ack after broadcast.
3. Client: optimistic stone + move sound, ack timeout → 1 retry same moveId → re-subscribe (resync); moveCount gap → re-subscribe.
4. Move list appended incrementally instead of rebuilding innerHTML each move.
## Don't
- No change to clock maths (diagnostic-page-sync); no swap2/draw/time events; keep legacy `tmatch:move` accepted.
## Traps
- Stale tab on old JS gets no `tmatch:moved` (same precedent as room #522): it recovers on reconnect/re-subscribe.
- Optimistic overlay must be cleared on moved2, ack error, and init.
## Done when
- server + jsdom tests, real-browser pass (isolated server), cache-bust OK.

## Implemented
- Server: `tmatch:move2` `[x,y,moveId,pairingId]` + ack, `match._moveAcks` replay, `tmatch:moved2` (MovedCodec); object `tmatch:move` still accepted, `tmatch:moved` no longer emitted.
- Client: optimistic stone, ack timeout → 1 retry → re-subscribe, gap → re-subscribe, incremental move list; B86 click→ack instrumentation removed (superseded). `moved-codec.js` loaded in tournament-match.html.
- Tests: server `TournamentMatchHandler.test.js` (#560 block, 7), jsdom `tournament-match-move2.test.js` (9), `tournament-match-board-resize` moved to moved2. `npm test` 6047 green.
- Rate limit: `tmatch:move2` joins the shared `move` bucket (was `default`, 20/5 s, and alternating with game:move doubled the budget).
- Room-parity click guard (user 2026-12-06 "bỏ thông báo nước đã đánh… giống Normal Room"): occupied cell / not my turn
  (spectators too) / move in flight → nothing sent; a server refusal or retry → quiet `.chat-msg--system` line, no `alert()`.
- `scripts/tournament-latency-test.js` + `scripts/bot-tournament.js` moved to move2/moved2 (they waited on the removed `tmatch:moved`).
- Real-browser pass (isolated :3101, scratch DB): guest in Chromium vs `bot-tournament --human`; move2 out → moved2 → ack,
  occupied-cell double click sends nothing, 0 alerts, 0 console errors, final board = 9 moves + win line. 3-bot RR: 476 moves, completed.
- Measured 2026-12-06 via dev.play3cr.win (CF tunnel → PC :3000, guest Chromium vs bot, single-click mode; before = ae6a61a4):
  click→stone drawn p50 90 / p90 429 / max 652 ms (n=16) → p50 1 / p90 2 / max 3 ms (n=21); click→server echo unchanged
  (p50 90–91, p90 ~400–430 ms: the tunnel). Not re-measured on prod (#560 not deployed).
