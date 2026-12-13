# F643 — libgomo P3 spike: prove libgomo + Rapfi wasm matches the JS engine layer
**Status:** ✅ DONE 2026-12-13 — spike result NO-GO for P4 until libgomo fixes G1 (`YXNBEST n`) + G2 (wall 2nd-move distance); report `features/rapfi-engine/p3-report.md`, harness `tools/libgomo-spike/` on `feature/libgomo-spike` (not merged/pushed).
**Area:** tools/libgomo-spike/ (new), features/rapfi-engine/p3-report.md (new), features/rapfi-engine/libgomo-integration-plan.md. No server/, public/, client-v2/ edits.
**From:** features/rapfi-engine/p3-spike-plan.md (owner "Approve plan", 2026-12-13); parent plan libgomo-integration-plan.md   **Depends:** libgomo 8594a3e (WKR-14 done)

## Problem
P4 deletes RuleMapper/EngineOutputParser/normalizer. Gate (owner 2026-12-02): P3 must show libgomo reproduces the JS layer's commands and events first. P2's replay only matched transcript-derived expectations, not the JS layer.

## Scope
Follow `features/rapfi-engine/p3-spike-plan.md` tasks 1-7 in order: vendor+pin, command parity (A), event parity (B), classic Worker bundle, live parity in a browser Worker (C), stop/deadline/size, report + go/no-go.

## Don't
- No product code change; no flag change; no server start (static files only, real DB untouched).
- Never commit Rapfi binaries or gomo.wasm; never `git add -A`.
- No merge/push until the owner asks. Branch `feature/libgomo-spike` off `dev`.

## Traps
- Rapfi wasm/.data are identical to server/engine-files/d0373e3738fd: no new build needed.
- worker_transport.mjs is ESM, the production Worker is classic: bundle with esbuild iife.
- Profile sends BOARD/BEGIN and lacks YXNBEST n, YXPLAYSELF/YXOPPDIST: expected GAPs.
- Multi build is nondeterministic: run the legacy path twice first, compare only forced/mate moves where it varies.

## Why this way
Throwaway harness keeps P4 decisions evidence-based; alternatives (refactor first, compare by eye) rejected by the owner's gate. Knowledge notes: none.

## Done when
- Every case is equal, equivalent (allowlisted with reason) or a GAP with an owner; both stop paths verified; size within +0.5 MB.
- `p3-report.md` has go/no-go for P4; the libgomo plan marks P0-P2 done; GAP list sent to the libgomo session.
