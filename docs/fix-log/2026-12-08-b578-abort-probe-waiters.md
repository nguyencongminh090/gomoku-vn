# 2026-12-08 22:08 — #578 follow-up: stop aborted probe waiter from pre-reaping shared or under-cap siblings
## Prompt
"Doublecheck, then I will let Claude Opus review"
## Root cause
In `probeSiblingsAtCap`, an aborted incoming tab (`settledByAbort`) ran `reapDeadSiblings([s])` directly inside the shared `inFlightProbes` `.then` callback: (1) if a concurrent live waiter (e.g. room reload) shared that probe, the aborted waiter's `.then` could reap `s` before the live waiter's `io.on('connection')` ran `trackSocket` (breaking the room-reload no-`game:interrupted` handoff and losing displacer attribution); (2) if another sibling closed mid-probe and dropped the session under `maxTabs`, the aborted waiter still background-reaped a slow sibling.
## Fix
- `server/socket/SocketHandler.js` (`probeWaiters`, `probeSiblingsAtCap`): track active unsettled waiters per sibling in a `WeakMap` and defer `settledByAbort` background reaps to `setImmediate`, skipping if any active waiter still owns `s`, `s` is already inactive, or the session is now below `maxTabs`. No `client/` change. Branch `fix/578-abort-probe-waiters` off `dev`.
## Verification
- `server/tests/multi-tab.test.js` (+2 tests, 73/73 passed; also relaxed shielded-retry timing bound to `< 400 ms` vs `>= 500 ms` unshielded): aborted 6th + sibling close mid-probe spares slow sibling; aborted 6th sharing probe with concurrent 7th room reload produces 0 `game:interrupted`.
- Full `npm test`: 350/350 suites, 6352/6352 tests passed.
- NOT verified: live browser / Playwright pass against Cloudflare Tunnel.
