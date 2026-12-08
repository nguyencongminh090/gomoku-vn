# B577 — Tab-cap probe admits a session revoked while it waits; aborted tab leaks a flood ref
**Status:** ✅ FIXED 2026-12-08 — [fix-log](../fix-log/2026-12-08-b577-tab-cap-probe-stale-session.md); closed conn uses `next(err)`, not a dropped `next()` (see there)
**Area:** `server/socket/SocketHandler.js` (B576 `io.use` probe, the `probeSiblingsAtCap(...).then` block), `server/tests/multi-tab.test.js`
**From:** verification of B576 (commit 1c44082a), 2026-12-08   **Depends:** B576

## Problem
The probe waits up to `TAB_LIMIT_PROBE_MS` (2.5 s) between `verifySocketToken` and `trackSocket`, then calls `next()` unconditionally. The waiting socket is in no index, so a revoke or close in that window misses it. Reproduced on a real Socket.IO server (4 live + 1 half-open sibling, `SessionManager` mocked):
- Another device logs in mid-probe: the old-session tab is admitted, kicks the new device (`session:kicked`) and calls `revokeOtherSessionsForUser(uid, oldSid)`. Breaks #68 (an evicted tab must not win the account back).
- `closeSessionSockets` (logout) mid-probe: the tab stays connected on the logged-out session. Account lock uses the same index; not reproduced.
- Incoming tab closes mid-probe: `next()` still runs the flood middleware, `bucket.refs++`, and no `disconnect` ever fires. After every socket closed, the `sessionFloods` entry remained with `refs` 1.

## Scope
1. When the probe settles and the incoming conn is not `open`: reap the dead siblings, do not call `next()`.
2. Otherwise re-run `sessionManager.getValidSession(socket.sessionId)` right before `next()`; invalid → reap, then `next(new Error('AUTH_INVALID'))`.
3. Correct the comment above `inFlightProbes` that says the ordering alone prevents the refs leak.

## Don't
- Recheck on the path that did not probe (it has no wait).
- Move the probe after `connection` (loses early client emits, see B576).

## Traps
- Recheck after the wait, with nothing async between it and `next()`; a check before the probe is a no-op.
- `multi-tab.test.js` mocks `SessionManager` with `revokeOtherSessionsForUser` only: add a `getValidSession` that can be revoked per test.
- On refusal, dead siblings must still be reaped: the `_reapDeadSiblings` handoff only runs in `connection` or its `setImmediate` fallback.

## Why this way
Revalidating at the point of use closes every revoke path at once. Rejected: tracking pending sockets in the index (they would count toward the cap and presence). Knowledge: none.

## Done when
- Server tests, each failing on 1c44082a: foreign login mid-probe → new device stays, old tab gets `AUTH_INVALID`, no second revoke; logout mid-probe → refused; account lock mid-probe → refused; abort mid-probe → no flood bucket left once all sockets close.
- Existing B576 tests still pass.
