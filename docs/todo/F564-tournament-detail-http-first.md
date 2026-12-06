# F564 — Tournament detail: first render from HTTP, socket for live updates
**Status:** ✅ DONE 2026-12-07 (branch `feature/564-tournament-detail-http-first`)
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
## Evidence
- Shared `buildTournamentDetail()` (`server/managers/tournament/detail-payload.js`) with monotonic `snapshotSeq` used by both `tournament:get` and `GET /api/tournaments/:tournamentId` (`verifyToken`, `Cache-Control: no-store`); `/public` still strips user/guest/captain IDs.
- Client: `tournament.html` loads `session.js` + `api-early.js` above stylesheets; `api-early.js` starts `/api/tournaments/:id` (+ `/api/shell` for members); `tournament-detail.js` renders from HTTP in parallel with `tournament:get` and guards out-of-order snapshots via `snapshotSeq` + `hasLiveSocketState`.
- Tests: `server/tests/tournament-detail-route.test.js`, `client/tests/tournament-detail-http-first.test.js`, `client/tests/api-early.test.js`; `npm test` 344/344 suites (6,173 tests) green; `node scripts/cache-bust.js` OK.
- Real-browser Playwright (isolated temp DB, local): `GET /api/tournaments/:id` 200 `no-store`, 0 console errors; time-to-detail 104 ms normal and 113 ms under a 1,500 ms delayed WebSocket. Prod VPS measurement pending deploy.
