# Accuracy Check · autonomous experiment handoff

## Prompt for the next session

```text
Continue Accuracy Check as autonomous research lead. Read AGENTS.md and
features/rapfi-engine/accuracy-math-handoff.md, especially the active mandate.

I authorize full local code access for experiments in this session. Write,
build, instrument, test and run research code and Rapfi. Use the audited
local backup read-only. Start Phase 9.1 now and continue through 9.2–9.5
as evidence permits. Run actual experiments and report reproducible results.
Do not wait for routine approvals. Keep private data local, production
untouched and engine leases disabled. No product rollout or Git publication.

Respond in Vietnamese. Write documentation in English.
```

## Active mandate for the next session

This authorization supersedes the previous research-only restrictions on **local experimental code, engine execution and model fitting**. It takes effect in the next session. The nine theoretical phases are documented. Start with experiments. Revisit assumptions when results contradict them. No scoring formula is approved.

Read [owner decisions](accuracy-check.md#two-scores-per-player), [presets](planning.md#accuracy-check-decisions), [archive audit](accuracy-dataset.md) and [validation protocol](accuracy-validation.md) first. Use the roadmap below for derivations. Follow path-scoped repository rules. Check the working tree before edits. The starting branch is feature/libgomo-p4, HEAD 50cf108a at handoff. P4 reference 7d2896ca is historical. Preserve uncommitted and untracked research notes, unrelated design files and editor state. Leave work uncommitted unless requested.

Use an isolated local research workspace. You may modify experimental copies of engine and application code, build binaries, add instrumentation, write tests, fit candidate models and run benchmarks. Inspect build scripts before use because [planning](planning.md) records destructive defaults and stale binaries. Verify actual versions. The supplied engine tree is at
`/run/media/ngmint/Data/Programming/Programming/C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/`.

Keep the original backup and source assets intact. No production or VPS access, live data collection, external uploads, P5 work, product activation, push, merge or deployment. Keep ENGINE_LEASES_ENABLED false. Keep derived rows, identifiers, models and large artifacts outside version control. Share only aggregate findings or synthetic examples. Claude Opus medium/high may independently review self-contained mathematical questions. Continue if unavailable.

## Experimental sequence

1. **9.1 · Reference feasibility.** Locate the owner-supplied local file `gomoku-20261212T203001Z.db.gz`. Record its checksum locally. Follow the audit's read-only procedure, never the live application database. Reconcile 146 Freestyle and 63 Standard candidates, 5,931 placements in total. Verify replay, rule, restrictions, ownership and endings before eligibility. Explain exclusions. Test the adjudicator on synthetic wins, overlines, counter-wins, forced choices and unresolved defenses. Draw a seeded representative pilot separately from enriched tactics. Measure feasible regret sets, settlement of each threshold, unresolved share and cost by rule. Compare independent move bounds with joint path constraints. A terminal win alone cannot label the preceding defense.
2. **9.2 · Search reliability.** Verify engine, network, configuration and perspective on controls. Start with a small timed smoke test to estimate throughput. Then use Fast Nodes at the full 5 million nodes per analyzed move for the primary comparison. Log actual work, completion, PV changes, repeats and stopping conditions. Separate repeatability from reference error. Scale workloads using measured cost. Never report reduced smoke-test budgets as presets.
3. **9.3 · Objective scoring.** Compare signed consecutive, same-root and targeted evidence where feasible on matched decisions. Evaluate both nested events, paired error bounds, abstentions, severe errors and per-player aggregation. Keep unresolved cases. Search agreement is a secondary measure. Do not label deeper Rapfi output as minimax truth.
4. **9.4 · Human difficulty.** Establish human and context eligibility before fitting. Compare simple reference risks against added threat and history features using grouped out-of-sample predictions. If human status or independent labels are inadequate, quantify the shortfall. Keep adjustment experiments separate from baseline calibration.
5. **9.5 · Independent validation.** Use the archive for development and feasibility. Freeze the protocol, pilot-based power calculation, split, thresholds and rejection gates before opening an independent test. A split of the audited archive cannot replace the reserved future sample. Without an independently authorized sample, leave final validation pending and finish all feasible local analyses.

Begin each stage with a falsifiable question and record the design before inspecting outcomes. Preserve seeds, exact commands, versions, configuration, sample counts, failure cases, timing and aggregate results in an English experiment log linked from this handoff. Distinguish measured findings from synthetic checks and proposals. Update the roadmap after each stage. If an input is unavailable, continue independent controls and document the exact blocker. End with evidence-based recommendations, remaining uncertainty and the next reproducible step.

See the [English experiment log](accuracy-experiments.md) for local results and reproduction.

## Research roadmap · 2026-12-14

Theoretical review through phase 9 is complete. See the [recommendation and untested claims](accuracy-validation.md#recommendation-across-all-nine-phases). The local pilot has run. The mandate above records its starting instructions. The original brief below records the starting assumptions. The archive audit is descriptive only. No scoring model has been validated.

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
