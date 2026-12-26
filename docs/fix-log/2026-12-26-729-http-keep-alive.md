# 2026-12-26 20:30 — #729 Node closed idle HTTP connections before the proxies did, so a request could be lost

## Prompt
"Optimize Backend to improve performance", for slow links (`features/slow-link-backend`). Found while reading how a request reaches Node.
Branch `feature/slow-link-backend` off `dev`.

## Root cause
`http.createServer(app)` left `keepAliveTimeout` at Node's default of 5 s. cloudflared keeps an idle origin connection for 90 s and Caddy for 2 min, so
the side that knows nothing about the next request closed first. A request sent in that moment gets a reset. The proxies (Go `net/http`) repeat only
idempotent requests, so a GET is saved and a POST (sign-in, socket ticket, message) becomes a 502.

## Fix
`HTTP_KEEP_ALIVE_MS = 125_000` for both listeners: longer than either proxy, so the proxy always closes first. `headersTimeout` stays at its default: it
does not cut idle connections on Node 22 (checked with a scratch server).

## Verification
- 400 connections, a POST after 5.98-6.02 s of silence: 44 lost before, 0 after.
- One connection, a POST after 110 s of silence: closed after 6 s before, answered after.
- `server/tests/shutdown-signals.test.js`: the answer advertises more than 120 s, and a parked connection does not delay the shutdown (< 5 s).
- Not measured on production: how many real 502s had this cause.
