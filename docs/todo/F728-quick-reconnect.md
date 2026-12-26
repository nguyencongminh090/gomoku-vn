# F728 — A short drop costs neither the first backoff step nor a ticket request
**Status:** ✅ DONE 2026-12-26 on `feature/slow-link-backend`, merged to `dev`
**Area:** `client-v2/src/shared/js/socket-client.js` (`_resume`, `_backOnline`), `server/socket/socket-ticket.js`, `server/socket/SocketHandler.js`
**From:** backend performance request, 2026-12-26   **Depends:** #631

## Problem
After any drop the client waits 1.0-1.5 s, then asks for a ticket through Cloudflare (a full round trip on the lossy leg), then connects. When the
network returns it still sits out the rest of its backoff step. A dead path on the direct route is noticed only after 6 s of silence although its
answers take 9-19 ms.

## Scope
1. The server hands every admitted socket the ticket for its next connection (`session:ticket`). Same rules as a requested one: single use, bound to
   session and route. It expires 2 min after its socket closed; 20 per session and minute, then the client is back to the HTTP route and its limits.
2. The client uses it once, 50-400 ms after a drop. If that fails, the old loop runs from its first step. On the direct route this attempt gives up after
   1.5 s instead of 4 (a connection request lost in a short outage is repeated too late); Cloudflare keeps 12 s.
3. `online` event: probe a socket that looks alive, or retry now. Direct route: answer deadline 2.5 s instead of 6 s (Cloudflare keeps 6 s).
4. A backoff step counts from the start of the attempt that failed (gRPC): one that hung until its timeout does not wait again.

## Don't
- No loop of quick attempts and no smaller steps: only the first attempt is quick, with jitter, so a mass drop stays spread.
- Not after `io server disconnect` (restart): the tickets lived in the old process.

## Traps
- `navigator.onLine === false` does not prove there is no network: try anyway, but keep the ticket for the `online` event.
- To keep a socket down in a test, stub `_resume` and `_retry` (`e2e/room-ghost-viewers-cleanup.spec.ts`).
- Turnstile on: a connected tab can keep reconnecting past the 10-minute grant without a new challenge. Bounded by the rules in Scope 1 and the tab cap.
- A test that cuts the socket more than 20 times a minute measures the fallback, not the quick path.

## Done when
- Below 1 s (p90) for a short drop on the direct route, not slower than before in any outage at p50 and p90; restart, logout, kick and tab limit behave as before (tests).
