# F527 — Verify reconnect backoff/jitter (thundering herd after restart)
**Status:** ✅ VERIFIED 2026-12-03 — spread adequate, no code change
**Area:** client/js/socket-client.js (~119: reconnectionDelay 1000, Max 5000)
**From:** BigTech summary 2026-12-03   **Depends:** —

## Problem
After a restart every client reconnects together. socket.io defaults add jitter (`randomizationFactor` 0.5, not overridden in client/js) but the 1-5 s cap may be tight for many users.
## Scope
1. Confirm effective options in the built client; simulate N clients vs a restarted server (scripts/capacity-test) and record the reconnect spread.
2. Only if the spike hurts: raise `reconnectionDelayMax` and/or `randomizationFactor`.
## Don't
- Don't slow single-user recovery noticeably; don't touch the resync logic.
## Done when
- Measured reconnect spread recorded; change (if any) has a test and cache-bust.

## Result (2026-12-03)
Built client = socket.io-client 4.8.4 (server/tests/socketio-versions.test.js pins the browser bundle to the same);
`randomizationFactor` not overridden → 0.5. Measured with `scripts/capacity-test/reconnect-spread.js`
(bare socket.io server, 500 clients, client options copied from socket-client.js):
- down 10 s: reconnects after server up p50 2.3 s, p90 3.8 s, max 5.0 s; peak 15% of clients per 500 ms.
- down 3 s: p50 1.2 s, p90 4.4 s, max 5.0 s; peak 25% per 500 ms.
The herd is spread over ~5 s (the delayMax cap); worst bucket at 500 clients ≈ 250 conn/s, far below the
burst of thousands of connections the stress test (docs/stress-test-report.md §10) survived. No change: raising
delayMax would slow single-user recovery (Don't). Revisit only if concurrent users reach thousands.
