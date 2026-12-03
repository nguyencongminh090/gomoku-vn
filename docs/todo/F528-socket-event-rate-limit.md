# F528 — Uniform per-socket rate limit (token bucket) for game/chat events
**Status:** ✅ DONE 2026-12-03 — merged to dev (not pushed, not deployed)
**Area:** server/socket/SocketHandler.js (`wrappedOn`), handlers
**From:** BigTech summary 2026-12-03   **Depends:** —

## Problem
HTTP uses express-rate-limit; socket limits are ad hoc (DmText, EngineHandler). Other events (move, chat, room actions) have no shared limiter (verify before building).
## Scope
1. Inventory which C→S events are already limited.
2. One token-bucket helper applied in `wrappedOn` with per-event budgets; over-limit → ack error, not disconnect; log counter.
## Don't
- Never throttle legitimate fast play or `moveId` retries; no per-IP rule behind Cloudflare without the real-IP handling (docs/knowledge/proxy-client-ip-rate-limit.md).
## Traps
- `wrappedOn` coerces a non-object first arg to `{}` (#435).
## Done when
- Tests: burst is cut, normal play and retries pass.
## Result
- Inventory: limited before = global flood cap (50/s, disconnect on streak), chat/react (ChatHandler), DM (DmText),
  lobby search (min interval), engine:* (EngineHandler). Unlimited = moves, offers, room/seat, tournament, subscribe.
- `server/socket/event-rate-limit.js`: per-socket token buckets in the connection closure. move 10 burst/4 per s
  (game:move, move2, tmatch:move, swap2), offer 5/0.2 per s, create 5/0.2 per s, default 20/5 per s.
  Exempt: lifecycle, net:ping, engine:*, the already-limited events above.
- Wired in `wrappedOn` before the #435 coercion; over-limit: ack `{ok:false,error,code:'RATE_LIMITED'}` or one
  `room:error` per bucket/s; one warn log per bucket/s; `metrics.socketRateLimited`. Never disconnects.
- No client change: `err.rate_limited` i18n exists; move ack error → no retry.
- Tests: `server/tests/socket-event-rate-limit.test.js`. Browser pass (isolated DB, :3101): 2 guests played a full
  game by clicks, 0 console errors; 30 `room:settings` burst → 10 RATE_LIMITED, socket still connected.

