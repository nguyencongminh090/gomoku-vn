# F730 — Page reads take turns behind live play
**Status:** ✅ DONE 2026-12-26 on `feature/slow-link-backend`, merged to `dev`
**Area:** `server/middleware/live-first.js`, `server/index.js`, `server/config.js` `LIVE_FIRST`, `server/utils/metrics.js` `readsRefused`
**From:** backend performance request, 2026-12-26   **Depends:** —

## Problem
One thread runs everything. All page reads that have arrived run to the end before the next socket packet is looked at, so a burst of page loads
(tournament start, crawler, restart) delays every live move, and one crawler delays every other visitor.

## Scope
1. GET and HEAD run in slices of 2 ms per turn of the event loop; sockets are served in between.
2. Waiting reads rotate between clients (by IP).
3. A read that would wait longer than 3 s gets 503 + `Retry-After`; in a line that never empties a new page already after 0.5 s. `/api` data of an open page
   keeps the 3 s; static files (by folder, not by extension, #733) are never refused for being late. 300 waiting reads per client at most.
4. Not in the line: writes, `/api/auth*`, `/api/socket-ticket`, health probes. `readsRefused` in the metrics.

## Don't
- Do not put writes or tickets in the line: they are the visitor's own action, and a refused ticket is a refused reconnect.

## Traps
- One read per turn is simpler but costs 8% of capacity; the slice costs nothing measurable.
- A read that is itself slow still blocks: this orders work, it does not make a slow query fast (`observability-slo.md`, slow-query log).
- Pages do not retry a 503 by themselves: they show their error text (Home keeps its static part until the next poll after 60 s).
- `readsRefused` is not in `http5xx`, so the uptime alert does not see it (`ops/vps/gomoku-uptime-alert.sh` reads `uncaught` and `http5xx` only).

## Done when
- Slowest move in a burst of 150 page loads: 55-78 ms (before: 211-268); no difference at normal load; tests for order, fairness and refusal.
