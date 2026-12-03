# F527 — Verify reconnect backoff/jitter (thundering herd after restart)
**Status:** OPEN (small; likely mostly satisfied)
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
