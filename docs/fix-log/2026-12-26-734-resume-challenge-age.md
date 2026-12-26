# 2026-12-26 23:22 — #734 Resume tickets let a session reconnect for ever on one Turnstile pass
## Prompt
"Do #734" (from the commit security review of 97ca2663)
## Root cause
`issueResume` (#728) was limited per minute only. Each admitted socket got a ticket for the next one, and nothing recorded how long ago the
session had passed Turnstile, so the chain never returned to `POST /api/socket-ticket`.
## Fix
- `server/socket/socket-ticket.js`: `issueGrant` (reached only after a passed challenge) records the pass per session; with Turnstile on,
  `issueResume` returns null from `RESUME_MAX_AGE_MS` = 1 h after it. Reusing a grant extends nothing. `turnstileEnabled` moved here from the route.
- Checked at issue only, never in `consume` (#728): a ticket already held still opens one connection, and that one gets none.
- 1 h: well above the 10-minute grant, so an ordinary sitting keeps the quick reconnect. Past it a drop goes through POST, as before #728.
- No per-IP limit on resume tickets: they exist only behind an admitted socket, are capped per session, and guest / login creation is already
  20 per IP and 15 minutes. An IP cap would mostly hit carrier NAT and mass reconnects.
- No client change: without a `session:ticket` it already takes the POST path.
## Verification
3 new tests in `server/tests/socket-ticket.test.js` (all fail without the check). cache-bust OK, typecheck, jest 5108/5108. Chromium, isolated
server with the Turnstile fixture: 3 chained resumes on raw sockets; reconnect-banner, real-player-gameplay, room-attachment, session-eviction 8/8.
NOT verified: real Turnstile widget; a browser past the 1 h age (unit test only); client-v2 gate skipped (server only).
