# F644 — libgomo P4: replace RuleMapper/EngineOutputParser/normalizer with libgomo (flag stays off)
**Status:** OPEN (size L: resolve the open questions in `features/rapfi-engine/planning.md` with the owner before any code)
**Area:** server/engine/ (RuleMapper, EngineOutputParser, normalizer, Job, transports/ClientWasmTransport, EngineHandler), client-v2/src/shared/js/engine/, server/engine-files/, features/rapfi-engine/
**From:** P3 spike GO 2026-12-14 (`features/rapfi-engine/p3-report.md`, libgomo `151bf43`); plan `features/rapfi-engine/libgomo-integration-plan.md` P4   **Depends:** #643 (done)

## Problem
P3 proved libgomo + the unchanged Rapfi `d0373e3738fd` equals the JS engine layer (live 20 PASS / 0 GAP). P4 swaps the hand-written command/event layer for libgomo behind `ENGINE_LEASES_ENABLED` (stays off).

## Scope
1. Pin libgomo `151bf43` (record sha256 of gomo.wasm/gomo.js/worker_transport.js); copy artifacts under server/engine-files/ (untracked, never commit binaries).
2. Worker: classic `worker_transport.js` + gomo.js + Rapfi in one Worker (as `tools/libgomo-spike/worker.src.js`).
3. App mapping like `tools/libgomo-spike/libgomo-map.js`: rules, options (incl. styleMargin), position, limits `multiPv` / `minSecondMoveDistance` / `maxNodes`.
4. New `engine:event` JSON protocol; ClientWasmTransport + EngineHandler adapt; untrusted-client limits kept.
5. App-side G7: derive nps, Black-view winrate, show `+M*`. G6: page terminates the Worker after turn time + grace.
6. Delete RuleMapper/EngineOutputParser/normalizer and their tests once the suite is green on the new path.
7. Single-thread fallback build via session `rapfi-6d`; record the new build hash and `ENGINE_SCALING_FACTOR` (131.3979 if the model is unchanged).

## Don't
- No flag flip, no prod deploy, no libgomo repo edits; never `git add -A`; never commit gomo.wasm or Rapfi binaries.
- Client engine output stays advisory (owner decision 2026-12-02).

## Traps
- libgomo sends `YXBOARD…DONE` and omits the board for an empty position; `ERROR` is fatal now (state `desynced`).
- Wall cells must reach the engine inside the position (libgomo AUD-08).
- Spike checks are not in `npm test`: port the golden cases into the server tests before deleting the JS layer.

## Why this way
Gate passed with evidence; staged behind the off flag so rollback is the flag. Knowledge notes: none.

## Done when
- Backend tests + jsdom green on the new path, golden cases ported; real-browser pass of opponent, analysis and hint on wall/portal/torus/Caro boards; old layer deleted; plan marks P4 done.
