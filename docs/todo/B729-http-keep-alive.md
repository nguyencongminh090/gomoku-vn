# B729 — Node closes idle HTTP connections before the proxies do, and a request can be lost
**Status:** ✅ FIXED 2026-12-26 on `feature/slow-link-backend`, merged to `dev`
**Area:** `server/config.js` `HTTP_KEEP_ALIVE_MS`, `server/index.js` `http.createServer`
**From:** backend performance request, 2026-12-26   **Depends:** —

## Problem
Node closes an idle keep-alive connection after 5 s (its default). cloudflared keeps it for 90 s, Caddy for 2 min, so the proxy regularly puts the
next request on a connection Node is just closing. A GET is retried by the proxy; a POST is not (Go `net/http`), and the visitor gets a 502.
Measured: 44 of 400 POSTs lost (`ECONNRESET`) when sent 5.98-6.02 s after the previous request. Every new connection also costs time under load.

## Scope
1. Node's timeout longer than both proxies: 125 s, for both listeners.
2. A test that an idle connection outlives them and that a shutdown still ends within 5 s.

## Don't
- Do not shorten it below the longest idle timeout of a proxy in front. A new proxy: check its default first.

## Traps
- `headersTimeout` does not cut idle keep-alive connections on Node 22 (checked); it stays at its default.
- `server.close()` closes idle connections by itself, so `kill_timeout` in pm2 is not affected.

## Done when
- 0 of 400 lost in the same measurement; shutdown test green.
