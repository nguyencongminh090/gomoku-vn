# 2026-12-08 12:24 — #573 Unbounded EngineHandler requestLimiters map

## Prompt
Follow-up check on #573 (`2c3a3c83`): `EngineHandler`'s per-user `requestLimiters` Map never removed entries for disconnected or ephemeral users/guests.

## Root cause
Moving `engine:request` rate limiting from per-socket closure to a module-level `Map<userId, fn>` left no cleanup or expiry sweep, while `allowRequest()` runs before `state.authorizer`.

## Fix
- `server/socket/handlers/EngineHandler.js`: store `{ start, n }` ordered by window start in `state.requestLimiters`, refresh order on rollover, prune expired windows from the front (O(1) amortized) in `allowRequestFor` and new `cleanupUser(userId)` (keeps active 60 s windows across reconnect so disconnect cannot bypass the limit).
- `server/socket/SocketHandler.js`: call `EngineHandler.cleanupUser(user.userId)` when the user's last active socket disconnects.

## Verification
- `server/tests/engine-handler.test.js`: active 60 s window survives disconnect + `cleanupUser`; expired windows for users and ephemeral guests are pruned down to 0.
- Full `npm test`: 350 suites / 6,318 tests passed.
