# B590 — v2 engine-access: single global authorizer + purpose-blind lease sweep
**Status:** ✅ FIXED 2026-12-09 — code uncommitted on feature/v2-spa (../gomoku-vn-wt-580); [fix-log](../fix-log/2026-12-09-b590-engine-authorizer-per-purpose.md)
**Area:** `server/v2/engine-access.js`, `server/socket/handlers/EngineHandler.js` (branch `feature/v2-spa`)
**From:** [F580 Round-4 review #16](../../features/v2-architecture/f580-review.md), 2026-12-09   **Depends:** F580 ✅; must land before #407 bot seat runs with `V2_ENABLED`

## Problem
`engine-access.wire()` calls `EngineHandler.setAuthorizer(authorize)`; `EngineHandler` has one authorizer slot, and v2's returns `FORBIDDEN` for every purpose but `analysis`. `sweep()` (every 1 s) revokes **every** lease whose owner is in a live game, whatever its purpose. Harmless today (no other authorizer). With #407 (bot seat, a lease used *during* a live game) and `V2_ENABLED`: either the bot lease is revoked each second, or the two authorizers overwrite each other depending on wiring order.

## Scope
1. `sweep()` and the per-job live-game checks act only on `purpose === 'analysis'` leases.
2. Authorizer per purpose (e.g. `EngineHandler.setAuthorizer(purpose, fn)` or a composing dispatcher); unknown purpose → `FORBIDDEN`.
## Don't
- Do NOT relax the owner rule: no analysis lease while the user plays a live game against a human.
- Do NOT touch v1 `client/`.
## Traps
- `EngineHandler._reset()` / tests clear `state.authorizer`; keep the test reset path working.
- `wire()` runs after `socketHandler.init(io)`: wiring order must stop mattering.
## Done when
- Server tests: a non-analysis lease survives `sweep()` while its owner is in a live game; v2 and a second purpose's authorizer both decide their own purpose regardless of wiring order. `server/tests/v2-prototype.test.js` stays green.
