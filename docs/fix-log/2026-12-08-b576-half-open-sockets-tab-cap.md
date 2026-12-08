# 2026-12-08 14:35 — #576 Half-open sockets count toward the 5-tab cap and the refused tab never retries
## Prompt
"do #576"
## Root cause
1. `SocketHandler` admission counted every socket in `_userSockets` for `sid` against `MAX_SOCKETS_PER_SESSION` (5) without checking liveness. A tab closed or reloaded on a dead network stays open until Engine.IO's `pingInterval + pingTimeout` (~45 s) expires; a reload has a fresh `clientId`, so same-tab reconnect replacement does not apply.
2. On `session:tab_limit`, `client/js/socket-client.js` called `this.destroy()` immediately, dropping all page listeners and never retrying after zombies expire or another tab closes.
## Fix
- `server/config.js`: added `TAB_LIMIT_PROBE_MS` (default 2500 ms, below `SocketClient.DIRECT_TIMEOUT_MS` 4000 ms).
- `server/socket/SocketHandler.js`: added `io.use` pre-flood liveness probe (`probeSibling` / `probeSiblingsAtCap` / `disconnectDeadSibling`) when same-session siblings reach `maxTabs`. Sends Engine.IO v4 `ping` (works for WebSocket & polling, end-to-end through Cloudflare), dedupes concurrent probes via `WeakMap`, exits early once all `maxTabs` answer or a slot frees, hands dead siblings to `io.on('connection')` so `trackSocket(incoming)` runs before synchronous disconnect (avoids false absence on room reload), and calls `conn.close(true)` to discard dead polling transports cleanly. Cap (5) and live siblings untouched.
- `client/js/socket-client.js`: replaced immediate `destroy()` on `session:tab_limit` with bounded backoff retries (`TAB_LIMIT_RETRY_DELAYS_MS = [10s, 20s, 30s]` + 2 s jitter), hidden-tab deferral (`visibilitychange`), `session:me`-gated admission (keeps banner steady and `auth.reconnect` unset on initial refusals), and permanent `destroy()` once exhausted (no reconnect storm).
- `client/js/room-early-join.js`, `client/js/tournament-detail.js`: re-emit initial room intent on `session:me` / `tournament:get` on reconnect after a `tab_limit` recovery.
- Branch `fix/576-half-open-sockets-tab-cap` off `dev` (F573/B576 exist only on `dev`). Knowledge: `docs/knowledge/realtime-reliability-resync.md`. `?v=` updated via `node scripts/cache-bust.js --write` (6 files, verify OK).
## Verification
- Server (`server/tests/multi-tab.test.js`, +7 tests with real TCP blackhole proxy): 1 half-open / all 5 half-open → new tab admitted without reload & live siblings untouched; 5 live → fast refusal (<1.2 s); concurrent 6th+7th race preserves cap 5; room reload at 5/5 avoids `game:interrupted` flash; mid-probe abort still reaps zombie; polling transport parity.
- Client (`client/tests/multi-tab-client.test.js` +3, `room-early-socket.test.js` +1): bounded retry exhaustion → `destroy()`, recovery on `session:me` hides banner & preserves listeners, hidden-tab deferral, `connect_error` bounding / `AUTH_INVALID` redirect, room-early-join re-emit on recovery.
- Full `npm test`: 350/350 suites, 6334/6334 tests passed.
- NOT verified: live browser / Playwright pass against Cloudflare Tunnel (real network lossy-link timing).
