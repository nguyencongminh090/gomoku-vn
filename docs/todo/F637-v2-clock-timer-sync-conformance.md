# F637 — Conformance test: v2 room clock calls timer-sync-core
**Status:** ✅ DONE 2026-12-13 — 3 tests added to timer-sync-conformance.test.js (clock.ts calls core, v1.ts binds shared file, no re-inlined maths); mutation-checked
**Area:** server/tests/timer-sync-conformance.test.js, client-v2/src/clock.ts, client-v2/src/shared/js/timer-sync-core.js
**From:** #636 review, 2026-12-12   **Depends:** —

## Problem
`timer-sync-conformance.test.js` checks that the v1 room files (`room-socket.js`, `game-ui.js`) call the core and keep
no inlined copy. The live room is v2 (`clock.ts`), which nothing checks, so the v2 room and /diag (now loading
`/shared/js/timer-sync-core.js`, #636) can drift silently — the trap `.claude/rules/diagnostic-page-sync.md` describes.

## Scope
1. Extend the conformance test to v2's clock path (`clock.ts` + whatever computes half-RTT / offset in v2): it calls the
   shared core, no re-inlined 8s clamp / 30s ceiling / 50/50 blend.

## Don't
- Don't change clock maths.

## Done when
- The test fails if `clock.ts` re-inlines the maths; `npm test` green.
