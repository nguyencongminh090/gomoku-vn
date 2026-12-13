# P3 libgomo spike: implementation plan

Status: PLAN for owner review, 2026-12-13. Not authorization to implement (design-intake rule).
Parent: `libgomo-integration-plan.md` (P3 = the gate before any refactor). Product code stays untouched.

> For agentic workers: use superpowers:executing-plans (tasks are sequential and share one harness).

**Goal:** prove that libgomo (`gomo.wasm` + Worker transport) plus the unchanged Rapfi wasm reproduces the JS layer's commands and events, in a real Worker, so P4 can delete `RuleMapper`/`EngineOutputParser`/`normalizer`.

**Architecture:** a throwaway harness under `tools/libgomo-spike/` (no `server/`, `public/`, `client-v2/` edits, so no cache-bust). Three comparisons: (A) commands, JS `JobFactory` lines vs libgomo units, no engine; (B) events, the 4 golden fixtures through `EngineOutputParser`+purposes vs libgomo JSON; (C) live, real Rapfi in a browser Worker driven by both paths on the same positions. Output: `features/rapfi-engine/p3-report.md` with a go/no-go and a libgomo gap list.

**Tech stack:** Node (jest/plain scripts), esbuild (already in the vite toolchain) to bundle the ESM transport into a classic Worker script, Playwright or Chrome for the browser pass.

**Inputs pinned:** libgomo `8594a3e` (WKR-14, `C++/Project/Personal/PyGomo`); Rapfi artifacts already in `server/engine-files/d0373e3738fd/` (see Pre-check).

## Pre-check findings (verified 2026-12-13)
1. **No new Rapfi build is needed.** `Rapfi_V3_PTR/.../wasm-web-release/rapfi-multi-simd128.wasm` and the `.data` are byte-identical to `server/engine-files/d0373e3738fd/`; `wasm-web-single-release/rapfi-single-simd128.wasm` is sha256 `0b4ba6a0…00ef`, identical to the deployed single build. The `rapfi-6d` dependency is therefore already satisfied; `ENGINE_SCALING_FACTOR` and the build hash do not change in P4 unless the model changes.
2. **P2's replay compared libgomo against a transcript-derived expectation, not against the JS layer.** P3 (B) closes that.
3. **Known command differences already visible** between `server/engine/RuleMapper.js` and `apps/gomo-cli/examples/rapfi-v3.ext`: profile sends `BOARD`/`BEGIN`, JS sends `YXBOARD` (walls first) and an empty `YXBOARD DONE`; profile has no `YXNBEST n`, `YXPLAYSELF 4`, `YXOPPDIST 4` (wall second-move rule), `STYLE_MARGIN`, `SHOW_DETAIL` per purpose; JS has no rect boards (`RECTSTART`). These are the expected "gap" candidates, not surprises.
4. **Worker packaging trap.** `gomo.js` is classic (MODULARIZE, global `createGomoModule`, works with `importScripts`), but `bindings/wasm/worker_transport.mjs` is ESM. The production Worker (`public/js/engine/engine.worker.js`) is classic and Rapfi's glue is loaded with `importScripts`; a module Worker has no `importScripts`. P3 bundles the transport with esbuild (`--format=iife`) and records "libgomo needs a classic build of the transport" as a P4 input.

## Global constraints
- No change under `server/`, `public/`, `client-v2/`, `standalone/`. Spike lives in `tools/libgomo-spike/` and `features/rapfi-engine/`.
- Rapfi binaries are GPL and untracked: the harness reads them from `server/engine-files/d0373e3738fd/` at run time; never copy them into git, never `git add -A`.
- `gomo.wasm`/`gomo.js` are not committed; `tools/libgomo-spike/sync.sh` copies them from the pinned libgomo checkout and writes `SOURCE.md` (commit, sha256, size).
- Do not start `server/index.js`; the browser pass serves static files only (COOP/COEP headers for the multi build), so the real DB is never touched (`playwright-e2e-safety`).
- Client engine output is advisory (owner decision 3): the spike compares output, it adds no trust.
- Branch `feature/libgomo-spike` off `dev`; one commit per task; no merge or push until the owner asks.
- Tracking: on "go", record `docs/todo/F643-libgomo-p3-spike.md` + one `TODO.md` line (read the `.claude/rules/tracking-files.md` model-tier rule first).

## Review focus (not covered by the golden fixtures)
1. Empty board: JS `YXBOARD DONE` vs profile `BEGIN`. Must give the same first move on freestyle and Caro.
2. Wall board with Black's 2nd/White's 2nd move: JS uses `YXPLAYSELF 4`/`YXOPPDIST 4`; libgomo has no equivalent. Expect a gap; test that the engine move still obeys the distance rule.
3. Opponent move onto a WALL or onto a retried `YXBLOCK` cell (rejected engine move).
4. Engine `ERROR Unknown command` mid-session: libgomo must report Desynced, JS reports an error event.
5. Two modules in one Worker: a 15-line BOARD block must arrive at Rapfi as one `sendCommand` call, in order, while Rapfi prints during the call (pump buffering).

## File structure
- Create `tools/libgomo-spike/sync.sh`: copy pinned `gomo.{js,wasm}`, transport, profile, fixtures; write `SOURCE.md`.
- Create `tools/libgomo-spike/cases.js`: the shared case matrix (name, state, purpose, options, expected side to move).
- Create `tools/libgomo-spike/parity-commands.js`: comparison A.
- Create `tools/libgomo-spike/parity-events.js`: comparison B.
- Create `tools/libgomo-spike/worker.src.js` + `build.sh`: classic Worker bundle (Rapfi glue + gomo.wasm + transport).
- Create `tools/libgomo-spike/live.html`, `live.js`, `serve.js`, `live-run.js`: comparison C and the browser pass.
- Create `features/rapfi-engine/p3-report.md`: results and decision.
- Modify `features/rapfi-engine/libgomo-integration-plan.md`: mark P0 to P2 done, link the report.

## Task 1: Vendor and pin
**Produces:** `cases.js` exporting `CASES: Array<{ id: string, state: EngineGameState, purpose: 'opponent'|'analysis'|'hint'|'verify', opts: object }>` and a working `sync.sh`.
- [ ] Create the branch; write `sync.sh`; run it; check `SOURCE.md` shows commit `8594a3e` and `gomo.wasm` 549,617 B.
- [ ] Write `cases.js` with at least: freestyle/standard/caro empty; freestyle one stone; White to move; mate-in-3 Black; 1 wall; walls+portal; torus; wall+portal+torus; Caro with walls; wall second-move (n=1, n=2); zone first move; rejected-move `blocked` cell; opponent easy/normal/hard; analysis nbest 3. Derive states from `server/tests/engine-rulemapper.test.js` so they match what the product sends.
- [ ] Verify: `node -e "console.log(require('./tools/libgomo-spike/cases').CASES.length)"` prints a number >= 20.
- [ ] Commit.

## Task 2: Command parity (A)
**Consumes:** `JobFactory.create(purpose, {state,...opts})` returns `lines`; libgomo `WorkerTransport.setRules/setOptions/startSearch(position, limits)`.
**Produces:** `parity-commands.js` printing a table per case: `equal | equivalent | GAP` plus the diff.
- [ ] Failing test first: `jest tools/libgomo-spike/parity-commands.test.js` asserts `freestyle-one-stone` is `equal` after normalization.
- [ ] Implement `normalize(lines)`: upper-case INFO keys, drop `TIMEOUT_MATCH 0`/`SHOW_DETAIL`, map `YXBOARD`→`BOARD`, sort walls inside the board block only if order is proven irrelevant by task 5. Keep an explicit allowlist file `equivalents.json`; anything else is a GAP.
- [ ] Capture libgomo units with a `sendCommand` stub; assert each BOARD block is one unit (ADR-07).
- [ ] Run; commit the table into the report draft. Expected GAPs: wall second-move distance, nbest, STYLE_MARGIN.

## Task 3: Event parity (B)
**Consumes:** fixtures in `server/tests/fixtures/engine/*.txt`; `EngineOutputParser.feed(line)`; `AnalysisPurpose.parse(events,{stm})`.
**Produces:** `parity-events.js` mapping both sides to `{rank, move, cp|mate, winrate, pv, depth, nodes, sideToMove, blackView}`.
- [ ] Failing test: `white-to-move` Black-view eval equals JS `evalBlack.cp` and winrate equals `1 - winrate`.
- [ ] Implement the mapper; assert `mate-black-to-move`: JS `mateIn 3` vs libgomo `{kind:'mateIn',value:3}`; add a synthetic `+M*` line: libgomo `mateUnknown`, JS must not crash (record JS behavior).
- [ ] `error-and-block`: JS `kind:'error'` and libgomo state `desynced` after `ERROR Unknown command`.
- [ ] Verify all four fixtures pass; commit.

## Task 4: Classic Worker bundle
**Produces:** `dist/spike.worker.js` that, on `{type:'init', glue, wasm, data, dataName, gomoWasm}`, starts Rapfi (same `instantiateWasm`/`getPreloadedPackage` as `engine.worker.js`) and gomo, connects `WorkerTransport.sendCommand → engine.sendCommand`, `onReceiveStdout → transport.onEngineLine`, and posts `{type:'event', json}`.
- [ ] Bundle `worker_transport.mjs` with esbuild iife; load gomo with `importScripts`.
- [ ] Smoke: init both builds, send `startSearch` on the empty board, receive an `info` event and a best move.
- [ ] Verify in the browser console, then commit.

## Task 5: Live parity (C)
**Consumes:** Task 1 cases, Task 4 worker. Both paths use `INFO THREAD_NUM 1`, `MAX_NODE` fixed, `STRENGTH 100`.
- [ ] Gate: run the legacy path twice per case; if best move or eval differ between runs, mark the case "tolerance" (compare mate/forced moves only).
- [ ] Legacy path = JS `lines` sent as the same units over a raw Worker; libgomo path = Task 4. Compare best move, cp within 0, winrate within 1e-6, PV, side to move.
- [ ] Run walls/portal/torus/Caro, the empty board (Review focus 1) and wall second-move (focus 2).
- [ ] Check the rejected-move retry (focus 3) and an unknown command (focus 4).
- [ ] Verify with `node tools/libgomo-spike/live-run.js` (static server + headless Chrome); every case reports PASS or a recorded GAP; commit.

## Task 6: Stop, deadline and size
- [ ] Multi build: `capabilities().canStop` true; start a long search, `stop()`, assert a best move arrives within 1 s.
- [ ] Single build: `canStop` false; `INFO timeout_turn 500` ends the search by itself within 500 ms plus 300 ms slack; `terminate()` path leaves the Worker dead.
- [ ] Measure: gomo.wasm raw/gzip, init ms, per-search overhead ms vs legacy, Worker heap. Budget: +0.5 MB raw.
- [ ] Commit.

## Task 7: Report and decision
- [ ] Write `p3-report.md`: tables from tasks 2, 3, 5, 6; each GAP with owner (libgomo profile vs gomoku-vn app side) and a one-line fix; go/no-go for P4.
- [ ] Update `libgomo-integration-plan.md` (P0 to P2 done, P3 result, classic-transport finding); send the GAP list to the libgomo session.
- [ ] Commit docs only.

## Exit criteria
Every case is `equal`, `equivalent` (allowlisted with a reason) or a GAP with an owner; no unexplained command or event diff; both stop paths verified; size within budget. Any unresolved GAP that changes engine moves blocks P4.

## Not in P3
Server changes, `engine:event` protocol, deleting JS modules, flag changes, AI opponent UI, an npm package, Firefox/Safari checks (only Chrome here).
