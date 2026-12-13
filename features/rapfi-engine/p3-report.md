# P3 libgomo spike: report and go/no-go

Date: 2026-12-13. Plan: `p3-spike-plan.md`. Harness: `tools/libgomo-spike/` (branch `feature/libgomo-spike`, one commit per task, not pushed).
Pinned: libgomo `8594a3e` (gomo.wasm 549,617 B), Rapfi `server/engine-files/d0373e3738fd` (unchanged, no new build). Browser: system Chrome, headless, static server only (no app server, real DB untouched).
Re-run: `tools/libgomo-spike/sync.sh && build.sh`, then `node parity-commands.js`, `node parity-events.js`, `node live-run.js`, `node limits-run.js`; unit checks `node --test tools/libgomo-spike/parity-*.test.js`.

## Decision

**NO-GO for P4 as written; GO after two profile fixes in libgomo (G1, G2).** Everything else is equal, equivalent, or an app-side task P4 already owns.
Why: with the same position, libgomo plays the **same move, eval and PV as the JS layer** in every case except where the profile cannot send two commands the JS layer sends (`YXNBEST n` for n>1, `YXPLAYSELF/YXOPPDIST 4`). Those change engine moves, so they gate P4. Isolated proof: rerunning the legacy path with `YXNBEST 1` makes all 9 multi-PV analysis cases identical to libgomo (move, eval, PV).

## A. Commands (22 cases, JS `JobFactory` lines vs libgomo units, no engine)
| Result | Cases | Reason |
|---|---|---|
| equal | 0 | wording always differs (`YXBOARD`/`BOARD`, key case) |
| equivalent | 6 | opponent easy/normal/hard, rejected-move, zone first move, mate verify |
| GAP | 16 | 12 `YXNBEST n>1`, 3 wall second-move (`YXOPPDIST`/`YXPLAYSELF`), 1 `STYLE_MARGIN` |

Allowlisted equivalences (`equivalents.json`, each with a reason): INFO key case; `YXBOARD`→`BOARD`; empty board `BEGIN`; wall/stone order (walls last in libgomo); stone colours relative to side to move (own=1) instead of black=1; `CLEARPORTALS` not sent; `YXNBEST 1` and `PONDERING 0` are engine defaults. Walls order, colour numbering and `CLEARPORTALS` were **proven live** (section C). ADR-07 holds: every BOARD block and `YXBLOCK` reached Rapfi as one `sendCommand` unit in all 22 cases.

## B. Events (4 golden fixtures through JS parser+`AnalysisPurpose` vs libgomo JSON)
Identical on all four: best move, rank, move, cp, mate plies (Black view), win rate (Black view, 1e-6), depth, nodes, PV line, iteration count, side to move (WHITE to move: `1-winrate`, `-cp`).
| Finding | JS | libgomo | Owner |
|---|---|---|---|
| `+M*` (mate, unknown length) | cp=null, mate=null (dropped, no crash) | `{kind:mateUnknown}` | app: show as mate |
| `ERROR Unknown command` | `kind:'error'` event | `MessageEvent`, state stays `ready` | libgomo profile: add `fatal regex="^ERROR"` (then `desynced`, checked live) |
| Black-view win rate | provided | not provided | app: `stm==white ? 1-w : w` |
| `seldepth`, `drawrate`, `prior`, `stdev` | kept | not in `info` events | none used by the product (grep client-v2/server) |
| `nps` | `stats.nps` (lab page, engine panel) | not in events | app: `totalNodes/elapsed` |

## C. Live parity (headless Chrome Worker, single build, fresh Rapfi per run, `max_node` fixed)
22 cases: **PASS 10, GAP-nbest 9, GAP 2, TOLERANCE 1, FAIL 0.**
- PASS: empty board freestyle/standard/Caro (same first move, review focus 1), mate verify, opponent normal/hard/style-wall, rejected-move retry (blocked cell respected, focus 3), wall second-move n1 (move only), easy (random by design, STRENGTH<100).
- GAP-nbest (9): freestyle/white/wall/portal/torus/wall+portal+torus/Caro+walls/nbest3/maxnode. With `YXNBEST 1` on the legacy side all nine are identical to libgomo, which also proves wall order, colour numbering, `CLEARPORTALS`, Caro `extensions` mapping and torus/portal layout.
- GAP (2): wall second move. Bot wall rule says the 2nd stone is ≥4 away. Own 2nd move (n2): legacy plays 4 away, libgomo 1 away. Opponent reply after hint (n1): PV reply distance 4 vs 1.
- TOLERANCE (1): wall first-move zone (normal strength is not repeatable).
- Focus 4 (unknown command): legacy gets `ERROR Unknown command: FOOBAR`; libgomo state `ready` with the stock profile, `desynced` with `fatal regex="^ERROR"`. While idle no error event is emitted, so the app must read `state()` after each feed.
- Focus 5 (pump): all search commands reached Rapfi in order and one BOARD unit per search while Rapfi printed inside `sendCommand`; results correct.

## D. Stop, deadline, size
| Item | Result |
|---|---|
| multi build `canStop` | true; `stop()` on a 1.5 s search → best move after 2 ms (limit 1 s) |
| single build | profile needs `capabilities can_stop=false`; `stop()` → `unsupported`; `timeout_turn 500` ended in 484 ms; `terminate()` → hook fired, state `closed`, Worker dead |
| size | gomo.wasm 549,617 B (240,175 gzip) + gomo.js 15,782 + transport 9,107 = **574,506 B raw, 248,086 gzip**: **+50,218 B over the +0.5 MB raw budget** (gzip 0.24 MB). Owner decision needed |
| memory | gomo.wasm declares 260 pages = 16.25 MB initial (no HEAP export, cannot sample live) |
| init | single build 90 ms legacy vs 76 ms with gomo (median of 5; noise) |
| per search | +16 ms median (range -83..+54 ms) from 3 API round trips + search noise |

## Gap list
| # | Gap | Effect | Owner | One-line fix |
|---|---|---|---|---|
| G1 | profile sends no `YXNBEST n` | analysis (3 PV) searches differently, other PV ranks missing; blocks P4 | libgomo profile `rapfi-v3.ext` | add a request line using the PV count (`maxMultiPv` is 0 in capabilities now) |
| G2 | no `YXPLAYSELF 4` / `YXOPPDIST 4` on wall boards | bot plays illegal wall-rule 2nd move; blocks P4 | libgomo profile | conditional request line `when=walls` + move count 1/2, or a typed option in the search request |
| G3 | no `INFO STYLE_MARGIN` | Troll margin (default 60) not tunable; live case passed at default | libgomo profile | add `option styleMargin … setter="INFO STYLE_MARGIN {value}"` |
| G4 | `ERROR` not fatal | engine error does not desync | libgomo profile | add `fatal regex="^ERROR"`; app polls `state()` |
| G5 | transport is ESM only | production Worker is classic | libgomo | ship `worker_transport.js` classic (spike: `sed` strips the 2 `export` keywords, valid classic script) |
| G6 | single build deadline | `tick()` cannot run while the Worker is blocked in `sendCommand` | gomoku-vn app | page terminates the Worker after turn time + grace (today's hard stop); `timeout_turn` works as primary |
| G7 | `+M*`, Black-view win rate, nps | JS layer values missing from events | gomoku-vn app | derive in the event adapter |
| G8 | size +50 KB raw over budget | within gzip 0.24 MB | owner | accept, or strip gomo.wasm further |
| G9 | `YXBOARD` walls order, colours | none (live-proven equivalent) | none | no fix |

## Not covered
Firefox/Safari; the pthread-crash path; rect boards; Rapfi `STRENGTH<100` determinism; real network leases; Worker heap at runtime.
