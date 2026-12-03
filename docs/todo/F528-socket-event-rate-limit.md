# F528 — Uniform per-socket rate limit (token bucket) for game/chat events
**Status:** OPEN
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
