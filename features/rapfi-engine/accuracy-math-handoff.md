# Accuracy Check · autonomous experiment handoff

[Next session · Theory, Top 2 pilot and experiment plan](accuracy-research-handoff.md)

**Research priority · 2026-12-17.** [Complexity, human Accuracy and engine agreement](accuracy-complexity.md) sets out the four owner questions, the hard-position hypothesis and the mathematical and empirical tests.

## Earlier baseline direction · 2026-12-14

Follow the [approved baseline](accuracy-check.md#approved-baseline). The next research question is how to estimate winrate loss within one selected budget per move and assess agreement with deeper searches. Retain tactical proof checks and report their coverage. Independent validation remains pending.

The previous prompt and mandate below are historical. The owner paused proof-speed optimization, including the proposed paired search and replay benchmark. Reproducing 9.7 is unnecessary for baseline design.

## Historical handoff through 9.7

## Prompt for the next session

```text
Continue Accuracy Check as autonomous research lead. Read AGENTS.md and
features/rapfi-engine/accuracy-math-handoff.md, especially the active mandate.

I authorize full local code access for experiments in this session. Write,
build, instrument, test and run research code and Rapfi. Use the audited
local backup read-only. Reproduce Phase 9.7 with bash ~/accuracy-p97/reproduce97.sh.
The proposed follow-up is a paired search and replay benchmark on the same
machine. Retain the played-action implication and check every proof against
the original verifier.
Do not wait for routine approvals. Keep private data local, production
untouched and engine leases disabled. No product rollout or Git publication.

Respond in Vietnamese. Write documentation in English.
```

## Active mandate for the next session

The [pilot log](accuracy-experiments.md) records phases 9.1–9.7. Read it first. Independent validation remains pending. Focus this session on reference certificates. No scoring formula is approved.

Read [owner decisions](accuracy-check.md#two-scores-per-player), [presets](planning.md#accuracy-check-decisions), [archive audit](accuracy-dataset.md) and [validation protocol](accuracy-validation.md) first. Use the roadmap below for derivations. Follow path-scoped repository rules. Check the working tree before edits. The starting branch is feature/libgomo-p4, research baseline 1aaa8e74 (9.6 at this HEAD, 9.1–9.5 at 50cf108a). P4 reference 7d2896ca is historical. Preserve uncommitted and untracked research notes, unrelated design files and editor state. Leave work uncommitted unless requested.

Use an isolated local research workspace. You may modify experimental copies of engine and application code, build binaries, add instrumentation, write tests, fit candidate models and run benchmarks. Inspect build scripts before use because [planning](planning.md) records destructive defaults and stale binaries. Verify actual versions. The supplied engine tree is at
`/run/media/ngmint/Data/Programming/Programming/C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/`.

Keep the original backup and source assets intact. No production or VPS access, live data collection, external uploads, P5 work, product activation, push, merge or deployment. Keep ENGINE_LEASES_ENABLED false. Keep derived rows, identifiers, models and large artifacts outside version control. Share only aggregate findings or synthetic examples. Claude Opus medium/high may independently review self-contained mathematical questions. Continue if unavailable.

## Phase 9.7 replay cost · complete

Preserve both uncommitted documents and the private workspaces. The [experiment log](accuracy-experiments.md#97-can-cheaper-exhaustive-replay-change-the-ranking) records the paired comparison. Run the following locally with the same checkout.

```bash
export ENGINE_LEASES_ENABLED=false
bash ~/accuracy-p97/reproduce97.sh
```

The wrapper checks both manifests and the frozen inputs, repeats the amended controls, rebuilds paths, times four rounds and audits defense visits outside timing. It writes fresh logs. A missing optional child can be valid if the default still proves a win. Always test required children separately.

### Proposed follow-up · measure search and replay together

Can the Freestyle ranking survive fresh search costs and variable cutoff hits? Keep Standard separate. Predeclare paired repetitions, order, cutoffs and stopping rules. Reuse the same frame, 9.1 witnesses, depth and candidate order. Run both searches and fast verification on the same machine in each round. Record search CPU, replay CPU, changed proofs and joint gains per minute. Check every result against GameEngine outside timing and stop on disagreement. Keep the frozen 9.7 comparison as a control. Do not open the independent sample or fit scores.

### Original 9.7 brief

Both accuracy-experiments.md and this handoff are uncommitted. Preserve both. Read the [results](accuracy-experiments.md#96-can-branching-settle-more-decisions-per-additional-cpu-minute) before benchmarking.

**Question.** Can faster exhaustive replay preserve every verdict and improve settlements per CPU minute enough for trees to overtake lines?

> **Review note · Claude Opus 5.5 · 2026-12-14** (written as 9.7 was completing). Faster replay helps both arms, not only trees. At zero verification cost for both, the ceilings are about 222 versus 198 per minute for Freestyle (trees versus lines) and about 194 versus 545 for Standard. Step 4 below compares the tree ceiling with the line rate that still includes verification (336). The 9.7 result (199.2 versus 167.7 Freestyle, Standard lines winning) matches these ceilings. Every gain is a zero label, with no new half or full losses. Recommend an owner decision on the target ([accuracy-math.md §1 note](accuracy-math.md#1-what-did-the-move-give-up)) before the proposed search-plus-replay follow-up. If proofs continue, test raised caps rather than further speedups.

1. Record HEAD and status. Verify the original private inputs first.

```bash
export ENGINE_LEASES_ENABLED=false
cd ~/accuracy-p96
sha256sum -c code.sha && sha256sum -c frozen96.sha
bash reproduce96.sh
```

2. The wrapper writes a fresh run subdirectory. Use the eight **top-level** JSON batches pinned by frozen96.sha for timing. A repeat lost one Standard tree witness at the CPU cutoff despite identical settlement totals. Keep originals intact. Work in a new mode-0700 directory outside Git. In each batch [proofs, results, searchCPU, totalCPU], arm 0 means lines and 1 means trees. Combine pilot and rest once. Expect 11 / 69 Freestyle and 9 / 19 Standard new winning proofs.
3. Read check.js, controls96.py, bench96.py and sensitivity.py. Freeze mutation cases, timing boundaries, repetitions, paired order and stop rules before measuring. Compare the original GameEngine checker with the candidate on every certificate and mutation. Independently enumerate every defense. Include missing children, corrupt leaves, remote counter-wins, counter-fours and Standard overlines. Stop and isolate disagreements. Keep search and depth fixed.
4. Retain the played-action implication. Existing witnesses alone settle 377/3010 and 130/1889. Lines add 4 and 6 joint zeros, trees add 22 and 12. Frozen 9.1 propagation alone added none in either arm. Report verification CPU separately and add the stored search CPU for end-to-end rates. Check the zero-verification cost floor first. Even free tree verification cannot beat the original Standard line rate at these search costs (12 × 60 / 3.72 ≈ 194 versus 336 per minute).
5. Append aggregate results, limitations and reproduction commands to the English experiment log. Update this handoff. Continue to defer human fitting, product work and independent testing.

## Phase 9.6 Branching tactical proofs

Original brief retained for reproduction.

**Question.** Can a bounded search covering multiple defensive replies certify more decisions per CPU minute than extending the forced-four search alone? Record the depth, node and CPU limits, candidate ordering, cache policy and stopping rule before inspecting new outcomes. Compare both approaches under matched resources. Keep the original certificates as a common starting point.

### Reproduce before extending

1. From the repository root, record Git status and HEAD. In `~/accuracy-p9` check `sha256sum -c code.sha` and run `bash reproduce.sh` for cached reproduction. The wrapper uses local assets and repeats synthetic controls. Keep this baseline intact. Work in a separate private directory with leases off. Check paths in the wrapper before reuse.
2. Inspect `archive.py` and `replay.js` for reconstruction, `pilot.py` for legal windows and path bounds, `extend.py` for forcing lines, and `challenge.py` plus `verify.js` for independent checks. The old linear witness format cannot represent a branching proof. Keep new certificates and traces local.
3. Preserve seed 914, original ordering, first 20 shuffled game suffixes per rule, exclusion of the first five placements and all unresolved decisions. Reconcile these joint counts before comparison.

| Rule | Pilot settled / decisions | Census settled / decisions | Full losses | Original CPU seconds |
|---|---:|---:|---:|---:|
| Freestyle | 42 / 525 | 315 / 3010 | 14 | 84.76 |
| Standard | 32 / 545 | 91 / 1889 | 0 | 25.45 |

### Build and challenge the verifier

- Start with threats that have multiple plausible defenses. At attacker nodes one winning action suffices. At defender nodes account for **every legal reply**, including remote moves, counter-wins and counter-threats. A compact exclusion requires an independently checkable refutation for every omitted reply. Candidate pruning may miss a proof. It cannot establish a loss.
- Store moves, side, board size, rule and terminal justification. Match complete states before sharing subtrees. Treat cutoffs, unsupported rules and missing branches as unknown. Check terminal wins immediately, including Standard exact-five and Freestyle overlines. Never infer a saved game from a block alone.
- Build a separate replay checker using GameEngine and independently enumerated empty cells. Test genuine multi-defense wins, a single saving reply, immediate counter-wins, overlines and exhausted budgets. Delete a required child and corrupt a leaf in synthetic certificates. Both mutations must fail verification. Cross-check small legal endgames by exhaustive minimax before using archive labels.
- Feed only checked root and played-action bounds into the existing path calculation. Preserve every previously proven result. Stop and isolate any contradiction, empty feasible set or failed replay. Rapfi may order moves, but an evaluation or mate announcement cannot certify a branch.

### Measure and report

Run synthetic controls, then the paired pilot, then scale to the census using measured cost. Report coverage if capped. Separate tactics from representative results. For each rule report both nested events, newly certified zero, half and full losses, unresolved share, local versus joint gains, per-seat interval widths, nodes, timeouts and CPU time including verification. Compare new settlements per additional CPU minute against deeper forcing lines. Report zero gains and failed hypotheses. Keep the original denominators.

Append aggregate results, commands, seeds, resource limits and failure cases to the [experiment log](accuracy-experiments.md). Update this roadmap and recommend the next reproducible step. Leave human fitting, product changes and independent testing deferred.

## Historical experimental sequence · 9.1–9.5

1. **9.1 · Reference feasibility.** Locate the owner-supplied local file `gomoku-20261212T203001Z.db.gz`. Record its checksum locally. Follow the audit's read-only procedure, never the live application database. Reconcile 146 Freestyle and 63 Standard candidates, 5,931 placements in total. Verify replay, rule, restrictions, ownership and endings before eligibility. Explain exclusions. Test the adjudicator on synthetic wins, overlines, counter-wins, forced choices and unresolved defenses. Draw a seeded representative pilot separately from enriched tactics. Measure feasible regret sets, settlement of each threshold, unresolved share and cost by rule. Compare independent move bounds with joint path constraints. A terminal win alone cannot label the preceding defense.
2. **9.2 · Search reliability.** Verify engine, network, configuration and perspective on controls. Start with a small timed smoke test to estimate throughput. Then use Fast Nodes at the full 5 million nodes per analyzed move for the primary comparison. Log actual work, completion, PV changes, repeats and stopping conditions. Separate repeatability from reference error. Scale workloads using measured cost. Never report reduced smoke-test budgets as presets.
3. **9.3 · Objective scoring.** Compare signed consecutive, same-root and targeted evidence where feasible on matched decisions. Evaluate both nested events, paired error bounds, abstentions, severe errors and per-player aggregation. Keep unresolved cases. Search agreement is a secondary measure. Do not label deeper Rapfi output as minimax truth.
4. **9.4 · Human difficulty.** Establish human and context eligibility before fitting. Compare simple reference risks against added threat and history features using grouped out-of-sample predictions. If human status or independent labels are inadequate, quantify the shortfall. Keep adjustment experiments separate from baseline calibration.
5. **9.5 · Independent validation.** Use the archive for development and feasibility. Freeze the protocol, pilot-based power calculation, split, thresholds and rejection gates before opening an independent test. A split of the audited archive cannot replace the reserved future sample. Without an independently authorized sample, leave final validation pending and finish all feasible local analyses.

Begin each stage with a falsifiable question and record the design before inspecting outcomes. Preserve seeds, exact commands, versions, configuration, sample counts, failure cases, timing and aggregate results in an English experiment log linked from this handoff. Distinguish measured findings from synthetic checks and proposals. Update the roadmap after each stage. If an input is unavailable, continue independent controls and document the exact blocker. End with evidence-based recommendations, remaining uncertainty and the next reproducible step.

See the [English experiment log](accuracy-experiments.md) for local results and reproduction.

## Research roadmap · 2026-12-14

Theoretical review through phase 9 is complete. See the [recommendation and untested claims](accuracy-validation.md#recommendation-across-all-nine-phases). The local pilot has run. Phase 9.7 is complete. Fresh paired search costs remain to be tested. The original brief below records the starting assumptions. The archive audit is descriptive only. No scoring model has been validated.

| Phase | Research question or deliverable | Status |
|---|---|---|
| 1 | Mathematical foundation of objective Move Accuracy | [Minimax derivation](accuracy-math.md). Draw credit provisional. Phase 6 revises exclusions. |
| 2 | Dataset feasibility | [209 pilot candidates](accuracy-dataset.md). Legal eligibility and human status unknown. |
| 3 | Engine evaluation uncertainty | [Finite traces cannot identify bias](accuracy-search.md). Source audit and counterexamples. Predictive value and binary parity unknown. |
| 4 | Reference sampling | [Witness bounds and cost allocation](accuracy-scores.md#4-reference-design). Resolution rates and costs unknown. |
| 5 | Move Accuracy | [Nested probability derivation](accuracy-scores.md#5-probabilistic-move-accuracy). Point calibration needs labels. |
| 6 | Game Accuracy | [Fixed denominator](accuracy-scores.md#6-per-player-game-accuracy). Dilution example revises phase 1. Exclusion policy open. |
| 7 | Difficulty | [Reference mover risk](accuracy-scores.md#7-human-difficulty). Entropy counterexamples. Human strata unverified. |
| 8 | Adjusted Accuracy | [Midpoint relief](accuracy-scores.md#8-difficulty-adjusted-accuracy) preserves endpoints. Ranking reversals possible. Credit policy open. |
| 9 | Held-out validation | [Protocol and power scenarios](accuracy-validation.md). Joint paths tighten bounds. Actual power and validation pending. |
| 9.1 | Reference feasibility | [Pilot and census](accuracy-experiments.md). Shallow witnesses fail the yield target. |
| 9.2 | Search reliability | [Native tests](accuracy-experiments.md). Two repeat pairs matched. Standard 19 lacks compatible weights. |
| 9.3 | Objective scoring | [Paired pilot](accuracy-experiments.md). Reject the restricted heuristic. Calibration pending. |
| 9.4 | Human difficulty | [Eligibility audit](accuracy-experiments.md). No verified human and clock cohort. |
| 9.5 | Independent validation | [Power and gates](accuracy-experiments.md). Development only. Future test unopened. |
| 9.6 | [Branching tactical proofs](#phase-96-branching-tactical-proofs) | Complete. More settlements with played-action evidence, lower yield per CPU minute. |
| 9.7 | [Replay cost](#phase-97-replay-cost--complete) | Complete. With stored search CPU and faster replay, trees led in Freestyle and lines led in Standard in all four rounds. |

### Historical phase 3 brief

1. **3.1 Convergence.** Define the target, sampling population and source of randomness in V(d) = V* + b(d) + ε(d). Separate systematic bias from variation across runs. Examine what a finite sequence of dependent search iterations can identify.
2. **3.2 Stability versus accuracy.** Contrast a stable evaluation that reverses after a deeper tactical discovery with a volatile one that settles near the reference. Specify a falsifiable test of whether stability predicts error beyond budget and depth.
3. **3.3 Rapfi evidence.** Review the supplied Rapfi source read-only. Examine evaluation, best move and PV histories, selective depth, node allocation, bound direction, aspiration failures, tactical evidence and NNUE versus search disagreement. Distinguish available observations from hypothetical engine changes.
4. **3.4 Statistical alternatives.** Compare Bayesian and frequentist error models, empirical calibration, conformal coverage and sequential analysis. State assumptions, dependence and stopping effects, and which guarantees apply to individual decisions or populations.
5. **3.5 Loss probabilities.** Determine what evidence could identify P(R ≥ r | E) for r = ½ and 1 under the proposed minimax convention. Document counterexamples, required reference labels and a prospective validation design.

Use the audited archive as the development candidate. Reserve any future production sample for independent validation. The local Rapfi source for read-only research is at `/run/media/ngmint/Data/Programming/Programming/C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/`. The dataset audit is sufficient for planning. No production access or additional data collection.

## Historical starting brief

1. Read [the two approved scores](accuracy-check.md#two-scores-per-player) and the remaining research notes in that file. Review [preset constraints](planning.md#accuracy-check-decisions). [Backend §11](backend-design.md#11-evaluation--pv-extraction-normalized-result-model) is historical context only.
2. Keep **Accuracy** as the objective baseline. Report **Difficulty-adjusted Accuracy** alongside it for each player. Equal losses of equal reliability receive the same baseline treatment regardless of human difficulty. The method labels A/B in the research notes refer to statistical versus neural approaches. Neither method has been selected.
3. No formula, thresholds, reference population, weighting, exclusions or mate policy approved. No real-game validation yet. The examples below are thought experiments.

## First research problem

What quantity should measure the loss attributable to a move when the best legal alternative and the value of the played move are both estimated with error?

Begin with a latent mover value Q(s,a) under explicitly stated continuation assumptions. Examine regret max over legal b of Q(s,b) minus Q(s,a). Specify the value scale, draw convention and what the estimator can identify. Distinguish a forced outcome from an engine estimate and from a human win frequency.

- Compare raw evaluation, bounded winrate and outcome-based loss on identical cases. P4's Black-view field is best.evalBlack.winrate. Keep the mover fixed across both positions. The numeric sigmoid scale is 131.3979. Preserve signed unknown-distance mates.
- Compare same-root estimates and consecutive positions. Derive the effects of selecting a noisy maximum, correlated errors, unequal depth and clipping negative differences. Avoid assuming independent search iterations. Test equal alternatives, an engine first choice falling from 80% to 45%, a unique defense, a longer forced win and a lost position that becomes playable again.
- Only then compare mappings to 0–100 and per-player aggregation. State invariants, trade-offs and counterexamples. Identify which parameters require evidence. Preserve full per-move budgets for either Time or Nodes.
- For the adjusted score, separate human difficulty from engine uncertainty. Test whether top-K entropy, gaps, acceptable choices, threats or history identify difficulty. Five equal wins and five equal losses have identical entropy. An obvious block and a hidden defense can share the same gap. Specify a human reference population and a falsifiable test before recommending an adjustment.
