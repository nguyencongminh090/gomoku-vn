# Plan: replace the hand-written engine layer with libgomo (WASM, client-side)

Status: P4 complete 2026-12-14 (#644). Leases remain disabled. P5 policy approved. Implementation pending.
Inputs: `libgomo-feedback-prompt.md`, PyGomo `docs/reports/libgomo-feedback-gomoku-vn-2026-12-02.md`, `libgomo-owner-answers.md`.

## Goal
The engine runs on the player's device. libgomo (compiled to WASM, in the same Worker as Rapfi) owns command encoding and output parsing. The server keeps leases, deadlines and move validation. Engine upgrades change profile data, not platform code.

## Non-goals
Server-side engine; new gameplay (AI opponent UI stays F407); COOP/COEP site-wide.

## Migration from P3 to P4
| Concern | Today (server JS) | Target |
|---|---|---|
| Rules to commands | `server/engine/RuleMapper.js` | libgomo profile (Caro RULE 8, walls, portals, torus, YXBLOCK, INFO) |
| Output parsing | `EngineOutputParser.js`, `normalizer.js` | libgomo events as JSON, side to move on each event |
| Wire | server relays raw lines (`ClientWasmTransport`) | client sends JSON events; server relays no lines |
| Stop / respawn / soft deadline | server + `engine-host.js` | Worker timer + libgomo capabilities (`canStop`); app owns respawn |
| Lease, TTL, file route, isolation, move validation | server | unchanged |
| Purposes (opponent/analysis/verify/hint) | `server/engine/purposes/*` | stay server-side as presets (STRENGTH, MAX_NODE, nbest, deadline) |

## Phases
- **P0 done (libgomo):** WALL-cell bug fixed (ae99a79); size spike: core+parse+Gomocup 0.35 MB raw / 0.16 MB gzip (-Oz) vs Rapfi wasm 1.48 MB. Budget decision: accept up to about +0.5 MB raw including JSON layer.
- **P1 libgomo done (8594a3e):** designs first (planning, ADR, todos <= M):** single-thread/timer model (no reader thread, no `std::thread` watchdog); whole-block `Transport` write; capabilities (`canStop`, rect, multi-PV); PV count in request; side to move on `InfoEvent`; fatal `ERROR Unknown command`; profile covers Caro/walls/portals/torus/YXBLOCK/INFO so no custom encoder. Profile text is the update mechanism for new engine versions.
- **P2 libgomo done (WKR-12..14):** JSON C API with handles, emcmake build, JS Worker transport glue; ship `gomo.wasm` + `gomo.js`.
- **P3 DONE 2026-12-14.** GO on libgomo `151bf43` after the profile fixes. See [P3 results](p3-report.md).
- **P4 DONE 2026-12-14.** Express checks the live lease for downloads. Server sends a structured search request. The classic Worker runs libgomo and Rapfi, batches detail frames through `engine:event` and returns a coordinate through `engine:done`. Server validates perspective, coordinates and limits, then computes Black win rate and NPS. Unknown mate distance stays explicit.
- **P5 policy approved.** [Access and release](p5-access-release.md) · [Accuracy first](planning.md). Verify permissions, download lifecycle and corresponding source before activation.

## P4 build and verification

- Keep Rapfi `d0373e3738fd` (0.43.02, source tree `840db974…f751e` per #406). The existing rapfi-6d single fallback and multi model match the P3 artifacts. Scaling factor remains 131.3979.
- Pin libgomo `151bf43f5719aecdb979005db12bcbd2416db648`. Verify SHA-256 against the [artifact manifest](../../tools/libgomo-spike/SOURCE.md). Copy `gomo.js`, `gomo.wasm`, `worker_transport.js` and `rapfi-v3.ext` from the pinned vendor directory alongside Rapfi under `server/engine-files/d0373e3738fd/`. Keep all artifacts untracked. P5 requires a fresh build URL to avoid legacy immutable entries and no-store for future downloads.
- The Worker receives both modules from the page. Use `instantiateWasm` for libgomo because this glue ignores the `wasmBinary` option and its default network fetch violates the Worker CSP.
- Run `node tools/engine-browser-check.js --exe /usr/bin/google-chrome` with and without `--multi` against the temporary DB. The historical spike requires `tools/libgomo-spike/build.sh` first to extract its old JS baseline from Git.

## Builds (2026-12-02)
- Multi: `Rapfi/build/wasm-web-release/rapfi-multi-simd128{,-relaxed}.{js,wasm,data}`.
- Single (by rapfi-6d): `Rapfi/build/wasm-web-single-release/rapfi-single-simd128.{js,wasm,data}`; wasm sha256 `0b4ba6a0…00ef` (same as the Nov 16 single build), `.data` identical to multi's (config + model embedded). SIMD128 required, no non-SIMD variant possible (source static_assert). Same `Rapfi({locateFile,onReceiveStdout,onReceiveStderr})` API, `sendCommand`, `terminate`.
- Single build: `sendCommand` blocks the worker for the whole search; YXSTOP is not heard AND a timer in the same worker cannot fire mid-search. So on single the soft deadline is the engine's own bound (`INFO timeout_turn` / `max_depth` / `timeout_match`, i.e. libgomo `Limits`), and a hard stop = server-side terminate + respawn.

## P3 acceptance criteria (collected)
- Same commands as `RuleMapper` for Caro/rect/walls/portals/torus; every YXBOARD carries `x,y,3`; each search starts with `YXBLOCKRESET`.
- `INFO PV … INFO PV DONE` detail block parsed by a Rapfi V3 profile frame (the win rate exists only there); `+M*`/`-M*` kept as a distinct "mate, distance unknown" state; fixtures in `server/tests/fixtures/engine/`.
- Side to move stamped on each event; check with a known position (side from stone parity).
- First-move zone is app-side: the engine is never asked (EngineService.js:100-105); not in the profile.
- Single build: limits go to the engine (`timeout_turn`, `max_depth`, `timeout_match`, `max_node`); multi build: STOP works.

## Risks and traps
- Client events are untrusted: the server accepts a move only after `GameEngine.makeMove`; analysis/verify output from the client is advisory, never used for rating or cheat decisions without a server-side check. Decide separately if verify needs server re-run.
- Two WASM modules in one Worker: the JS Transport must send each command to `sendCommand` one at a time and a BOARD block whole.
- Multi build needs cross-origin isolation (page opt-in); Safari lacks `credentialless`.
- Walls belong in position.layout.blocked. The profile/encoder must emit `x,y,3` lines inside every YXBOARD block (a block without them clears walls, libgomo AUD-08); `RuleMapper.positionLines` already does this, covered by P3 parity. GomocupEngine now rejects an engine move onto a WALL cell (ae99a79); KataGomo/GTP adapters do not yet.
- libgomo names may still move (namespace just renamed `pygomo` to `gomo`); pin a commit.
- GPL: Rapfi binaries are untracked (`server/engine-files/`); never `git add -A`.

## Decisions (owner, 2026-12-02)
1. P3 approved as the gate before any refactor.
2. Single-thread fallback Rapfi: session `rapfi-6d` builds it.
3. Client engine output (analysis, verify, hint) is advisory only. The server never uses it for rating or cheat decisions; only moves validated by `GameEngine.makeMove` count. A server-side re-run for cheat detection is a separate future item. (Owner delegated this call.)
