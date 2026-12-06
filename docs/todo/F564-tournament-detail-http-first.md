# F564 — Tournament detail: first render from HTTP, socket for live updates
**Status:** OPEN
**Area:** client/js/tournament-detail.js (applyDetail, initial `tournament:get`), server/routes/tournamentGames.js (`/public` detail), session-aware variant
**From:** B563 measurement 2026-12-06   **Depends:** —

## Problem
Detail page shows nothing until socket handshake + CONNECT + `tournament:get` round trip: 0.6–4 s through Cloudflare on a lossy path (B563). Server handler is ~1 ms.
## Scope
1. Decide (user) whether worth it: prod (VPS) numbers first — B563 measured only the PC dev tunnel.
2. Start a signed-in HTTP detail fetch at page load (GvnEarly pattern like `/api/home`), `applyDetail` from it; socket `tournament:detail` keeps updating.
## Don't
- Leak member-only fields through the public `/public` endpoint; reuse the socket payload builder.
## Traps
- Older HTTP snapshot arriving after a newer socket one must not overwrite it (compare a version/updatedAt).
## Done when
- Prod/dev before-after time-to-detail recorded; jsdom test for out-of-order snapshots.
