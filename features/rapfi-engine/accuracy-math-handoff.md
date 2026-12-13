# Accuracy Check · next session handoff

## Owner mandate

Focus exclusively on mathematical research for Accuracy Check. The assistant leads research. The owner collaborates by contributing ideas. Discuss in Vietnamese and write project notes in English. Follow AGENTS.md.

Independently frame hypotheses, find and cite primary sources, derive alternatives, challenge assumptions and recommend a model. Treat ideas from either collaborator as hypotheses until supported. Proceed with explicit provisional assumptions where possible. Reserve owner questions for genuine product choices. Distinguish approvals, mathematical consequences, empirical findings and proposals.

## Autonomous research mandate

Once the next session starts, manage all nine phases without waiting for approval between phases. Review the existing results of phases 1 and 2, then continue from 3.1 through 9. Revisit earlier assumptions if a later result contradicts them. Assign independent tasks such as derivation checks, literature review and counterexample searches to available agents as useful. The lead researcher resolves disagreements and owns the final synthesis.

The owner welcomes independent critique from Claude Opus at medium or high effort when available. Use self-contained mathematical questions and synthetic examples. Keep private data and backups local. Verify claims against derivations and primary sources. Continue independently if another model is unavailable.

At each phase, update the roadmap with the finding, evidence, unresolved assumptions and a link to the research note. Continue independent work if an empirical dependency blocks a conclusion. For phase 9, specify the held-out protocol, power analysis and rejection criteria. Leave empirical validation pending until authorized experiments supply evidence. Finish with a cross-phase recommendation and a list of untested claims.

## Research roadmap · 2026-12-14

Resume at **3.1 and 3.2**. The original brief below records the starting assumptions. The archive audit is descriptive only. No scoring model has been validated.

| Phase | Research question or deliverable | Status |
|---|---|---|
| 1 | Mathematical foundation of objective Move Accuracy | [Proposed](accuracy-math.md) |
| 2 | Dataset feasibility | [Archive audited](accuracy-dataset.md) |
| 3 | Engine evaluation uncertainty | Next |
| 4 | Ground truth and cost-efficient reference sampling | Planned |
| 5 | Probabilistic Move Accuracy | Planned |
| 6 | Per-player game aggregation | Planned |
| 7 | Human decision difficulty | Planned |
| 8 | Difficulty-adjusted Accuracy | Planned |
| 9 | Statistical validation on held-out evidence | Planned |

### Phase 3 · Research sequence

1. **3.1 Convergence.** Define the target, sampling population and source of randomness in V(d) = V* + b(d) + ε(d). Separate systematic bias from variation across runs. Examine what a finite sequence of dependent search iterations can identify.
2. **3.2 Stability versus accuracy.** Contrast a stable evaluation that reverses after a deeper tactical discovery with a volatile one that settles near the reference. Specify a falsifiable test of whether stability predicts error beyond budget and depth.
3. **3.3 Rapfi evidence.** Review the supplied Rapfi source read-only. Examine evaluation, best move and PV histories, selective depth, node allocation, bound direction, aspiration failures, tactical evidence and NNUE versus search disagreement. Distinguish available observations from hypothetical engine changes.
4. **3.4 Statistical alternatives.** Compare Bayesian and frequentist error models, empirical calibration, conformal coverage and sequential analysis. State assumptions, dependence and stopping effects, and which guarantees apply to individual decisions or populations.
5. **3.5 Loss probabilities.** Determine what evidence could identify P(R ≥ r | E) for r = ½ and 1 under the proposed minimax convention. Document counterexamples, required reference labels and a prospective validation design.

Use the audited archive as the development candidate. Reserve any future production sample for independent validation. The local Rapfi source for read-only research is at `/run/media/ngmint/Data/Programming/Programming/C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/`. The dataset audit is sufficient for planning. No production access or additional data collection.

## Original starting brief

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

## Expected output and boundaries

Maintain English research notes in this folder with definitions, derivations, worked examples, candidate comparisons, a reasoned recommendation, remaining uncertainty and a statistical validation plan. Establish the baseline assumptions before deriving the adjusted score.

P4 code reference at feature/libgomo-p4, 7d2896ca. The owner authorized a documentation commit for this handoff. Leave subsequent research edits uncommitted unless requested. Preserve unrelated design/ files. Research and documentation only. No implementation, engine runs, model training, P5 work, other product features, activation, push, merge or deployment. Keep ENGINE_LEASES_ENABLED false.
