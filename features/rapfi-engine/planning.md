# Rapfi engine backend — planning
[user_story](user_story.md) · [integration reference](engine-integration.md) · [state](diagram/state.md) · [sequence](diagram/uml_diagram/sequence-engine-job.md)
Status: design. TODO items #404–#407 written 2026-11-16 (docs/todo/F404–F407). Not authorized to implement until picked up.

## Done in this pass (step 1)
- Read the engine protocol, styles, wall/portal/torus/caro/rect docs, WASM CMake block and the GomokuBoardSite worker/client. Result: [engine-integration.md](engine-integration.md).
- Findings that change the plan: (1) only `gomoku-portal-ui-distribute/pbrain-rapfi` (2026-10-30) is current; `build*/` binaries and the **WASM (10-08) are stale** (no Caro/rect); (2) caro overline semantics differ server vs engine; (3) styles act only on wall/portal/torus boards; (4) swap2 only with freestyle; (5) `build.sh` has destructive defaults.
- No bot scaffolding exists in `server/` (only `diag-session`, unrelated).

## Decisions 2026-11-16 (user)
- Future work; backend must be **multi-purpose** (opponent/analysis/verify/hint), design patterns welcome → [backend-design.md](backend-design.md).
- Engine runs **on the client** (WASM); server leases files, drives jobs over socket, revokes at game end.
- Caro: exact-five blocked on both ends is not a win in both engine and server (agreed). Overline (6+) still differs: engine 6+ always wins, server also blocks it — rare, accepted for now; confirm when implementing.
- Bot games always on WALL/portal boards → styles act. Swap2 out of scope. Scope now: research + know-how only (no build).

## Owner direction 2026-12-14
- Authorize each engine workflow separately. Limit abuse of platform resources. Leases stay disabled.
- Verify the corresponding source package before any WASM release.
- Step 2 (AI opponent, #407) is deferred, including bot rating and difficulty levels.
- Owner chose A for #644. Run searches on client devices to keep CPU load off the web VPS. Express controls downloads and server jobs behind the existing Cloudflare Tunnel. Protocol secrecy cannot enforce revocation on downloaded copies.
- P5 must define and verify the role/permission matrix before activation.

## Approved roadmap and next discussion

- [Product order](user_story.md) starts with #2 Accuracy check (Normal). #1 Post-game analysis and #3 AI player (Pro) have reserved architecture boundaries only.
- [P5 decisions](p5-access-release.md) cover Normal access for signed-in accounts, restricted Lab, GPLv3 distribution with public versioned source, and lease-only memory with no HTTP caching. Keep the flag off.

### Accuracy Check decisions

[Next session · Theory, Top 2 pilot and experiment plan](accuracy-research-handoff.md)

**Research priority · 2026-12-17.** [Complexity, human Accuracy and engine agreement](accuracy-complexity.md) sets out the four owner questions, the hard-position hypothesis and the mathematical and empirical tests.

**2026-12-17 · Owner clarification.** The goal is to detect possible cheating by measuring engine similarity and identifying anomalous play. See [Accuracy Check and fair play](accuracy-fair-play.md) for candidate metrics and validation questions. [Production access](accuracy-requests.md) supersedes the original access plan below.

- All signed-in, unlocked accounts can check any public completed game, regardless of participation. Guests cannot use Accuracy Check. No Pro subscription or individual grant required.
- Choose Time or Nodes. Each analyzed move receives the full selected budget.

| Preset | Time per move | Nodes per move |
|---|---:|---:|
| Fast | 5 s | 5,000,000 |
| Medium | 30 s | 10,000,000 |
| High | 60 s | 50,000,000 |

The two columns are alternatives. Elapsed time for a node budget depends on device and position. Batching preserves each move’s individual budget.

- Show both [Accuracy and Difficulty-adjusted Accuracy](accuracy-check.md#two-scores-per-player) per player. Keep objective Accuracy as the baseline. Include move-quality metrics, win rate and accuracy graphs by move, preset, analysis duration and engine version.
- Save the last completed result locally in the browser only (option C). No server persistence or cross-device sync. Keep result data separate from lease-only engine files.
- [Owner decision · 2026-12-14](accuracy-check.md#approved-baseline) selects fixed-budget winrate loss as the practical baseline and minimax proofs for tactical checks. The [pilot](accuracy-experiments.md#97-can-cheaper-exhaustive-replay-change-the-ranking) now covers 9.1–9.7. See the [current research direction](accuracy-math-handoff.md#current-direction--2026-12-14).
- [Accuracy v1](accuracy-check.md#accuracy-v1) freezes the baseline for validation. [Review local v1](p5-verification.md#next-session). Defer labels and difficulty adjustment.
- [Swap2 opening record](swap2-opening-record.md) proposes per-game actor evidence for both replay sources. Storage and scoring policy await review.
- [Research handoff](accuracy-math-handoff.md) tracks the nine phases of mathematical research. Theory and validation design through phase 9 are documented. [Local experiments](accuracy-experiments.md) cover phases 9.1–9.5 through feasibility and power planning. Independent validation remains pending.

### Implementation constraints

P4 `server/engine/Job.js` passes both `maxNodes` and `turnTimeMs`. `AnalysisPurpose.js` caps each search at 5M nodes and 60 s. The existing v2 caller requests 2M nodes and 8 s. Validate any higher per-search caps for Accuracy separately. Keep a server deadline in node mode and distinguish early stops from reaching the requested budget.

### Recommendations to validate

- Scope browser results by account and game. Hide them on logout or account switch. Preserve the last completed result if a new run fails or is cancelled.
- Measure search quality and duration across game lengths on single and multi. Check the lease lifetime against long runs before fixing quotas.

## Superseded (kept for history)

1. **Purpose**: bot opponent, analysis/eval bar, puzzle verification, hints — which first? (changes load profile and rating rules)
2. **Where it runs**: A native pool (recommended for bot), B WASM in Node, C client WASM. See integration §6.
3. **Build WASM now?** Needed for B/C (rebuild with Caro+rect). Not built in this pass; run with `GOMOKU_ENGINE_DIR=<scratch>`.
4. **Rating**: bot games unrated? separate bot rating? exclude from integrity graph?
5. **Caro overline**: change server to "6+ never blocked" (matches engine, breaks current rule) or accept the rare engine mismatch?
6. **Unsupported combos** (swap2 × standard/caro/walls, rule sets the engine lacks): hide bot for them, or implement our own swap2 decision via engine analysis?
7. **Time**: bot thinking budget vs `TimerManager` clock (fixed node budget per difficulty vs fraction of remaining time)?
8. **Capacity**: expected concurrent bot games; cores/RAM on the host (decides pool size, threads, hash).
9. **GPL**: ship the MINT-P source with a server binary? Gate WASM to browsers as the site does?
10. **Step 2** of the task ("2. ...") was truncated — what comes next?

## Historical sequencing (superseded)
1. Engine adapter module (spawn, serialized queue, config block, parse PV) + contract tests with a fake engine and one real-binary smoke test.
2. Rule/constraint mapper (§4 table) with tests per rule/zone/distance.
3. Pool + health/timeout/respawn + metrics.
4. Product surface (bot seat / analysis endpoint) via `design-workflow`.
5. e2e + real-browser pass (`playwright-e2e-safety`).
Each step its own item/branch.
- Output parser: any message mode + retrieval info, extensible ([backend-design §10](backend-design.md)).
- Eval/PV extraction + normalized result model: [backend-design §11](backend-design.md).
- Scale factor = 131.3979 (from model file), not 200: [backend-design §11.1](backend-design.md).
