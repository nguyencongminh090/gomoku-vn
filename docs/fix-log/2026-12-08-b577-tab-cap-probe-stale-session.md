# 2026-12-08 20:25 — #577 Tab-cap probe admits a session revoked while it waits; aborted tab leaks a flood ref
## Prompt
"do #577"; then "Neon have just review and add fix to #577" (Gemini review: closed-conn guards on the unprobed path, direct-route code, throw handling)
## Root cause
The B576 probe put a wait of up to 2.5 s between `verifySocketToken` and `trackSocket`, then called `next()` on the pre-wait auth result. The waiting socket is in no index, so `closeSessionSockets` / `closeUserSockets` / foreign eviction cannot reach it, and a socket that closes before CONNECT never fires `disconnect`, so the flood middleware's `refs++` was never undone.
## Fix
- `server/socket/SocketHandler.js`, pre-probe + flood `io.use` and probe `.then`:
  - Refuse an already-closed conn (`socket.conn.readyState !== 'open'`) with `next(new Error('CLIENT_CLOSED'))` before probing siblings and at the top of the flood middleware (closes the pre-middleware `Namespace._add` `await _createSocket` gap on both unprobed and probed paths without touching DB on the unprobed path).
  - After probe settles: conn not `open` → reap, `next(new Error('CLIENT_CLOSED'))`; else `getValidSession(sid)` null → reap, `next(new Error(route === 'direct' ? 'AUTH_TICKET' : 'AUTH_INVALID'))` (matches `verifySocketToken` so direct-route clients fall back to CF instead of setting `gvn_sock_off` for 15 min); a throw (DB error) → `.catch` closes the conn and calls `next(err)`, so nothing is stranded in `_preConnectSockets` and the client's reconnect loop retries. Not `AUTH_INVALID`: that signs out a user whose session is valid. Comment above `inFlightProbes` corrected.
- Deviation from the todo ("do not call `next()`" on a closed conn): Socket.IO removes a socket from `nsp._preConnectSockets` only in the middleware callback, so dropping `next()` would swap the flood leak for a socket leak. An error still skips the flood middleware, and nothing is sent to a closed conn.
- Unprobed path DB recheck untouched. Slow-but-live siblings are #578. No `client/` change. Branch `fix/577-tab-cap-probe-stale-session` off `dev` (B576 exists only there).
## Verification
- `server/tests/multi-tab.test.js` +8 (real Socket.IO server, `SessionManager` mocked): foreign login, logout, account lock (all with 2000 ms probe window), session invalid with sockets open (ghost reaped, live tabs kept), direct-route mid-probe revocation (`AUTH_TICKET`), `getValidSession` throw mid-probe (conn dropped, tab gets in on its reconnect), tab closed mid-probe (no bucket, no connecting socket left), pre-middleware `40+41` polling close (no unprobed flood-ref leak, no sibling probe at cap).
- Full `npm test`: 350/350 suites, 6342/6342 tests.
- NOT verified: real browser, real SQLite sessions.
