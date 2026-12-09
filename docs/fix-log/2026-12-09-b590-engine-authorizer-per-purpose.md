# 2026-12-09 10:38 — #590 v2 engine-access: authorizer per purpose, sweep/analyze analysis-only
## Prompt
"do #590" (F580 round-4 review #16).
## Root cause
`EngineHandler` kept one authorizer slot and `engine-access.sweep()` revoked every lease whose owner was in a live game. v2's `wire()` would overwrite or be overwritten by the #407 bot-seat authorizer (wiring-order dependent), and the sweep would kill a bot lease each second.
## Fix
Branch `feature/v2-spa` (worktree ../gomoku-vn-wt-580, uncommitted). `EngineHandler.setAuthorizer(purpose, fn)` keeps a Map; a purpose with none → `ENGINE_FORBIDDEN`; the one-arg form throws `TypeError` (no silent global). `engine-access` registers only `'analysis'`; `sweep()` and `analyze()` act only on `purpose === 'analysis'` leases (a non-analysis lease → FORBIDDEN, not revoked). Owner rule unchanged. v1 `client/` untouched.
## Verification
Regression tests: `engine-handler.test.js` (per-purpose, order-independent re-wire, unset refused, one-arg throws), `v2-prototype.test.js` (opponent lease survives sweep in a live game; wire sets only analysis). `npm test` in the worktree: 352 suites / 6477 tests pass. Not run in a browser (server-only change).
