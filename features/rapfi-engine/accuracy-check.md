# Accuracy Check · Move quality and engine similarity

**Research priority · 2026-12-17.** [Complexity, human Accuracy and engine agreement](accuracy-complexity.md) sets out the four owner questions, the hard-position hypothesis and the mathematical and empirical tests.

**2026-12-17 · Owner clarification.** Detecting possible engine assistance is the ultimate goal. See [Accuracy Check and fair play](accuracy-fair-play.md). The scoring work below provides a move-quality baseline. [Current access and release status](accuracy-requests.md) supersede historical release notes below.

2026-12-14 · [Accuracy v1](#accuracy-v1) is frozen for validation. Earlier discussion below is historical. Implemented locally. Release remains pending.

[Planning and presets](planning.md#accuracy-check-decisions) · [Story](user_story.md) · [P5](p5-access-release.md) · [P3 evidence](p3-report.md) · [Historical alternatives in §11](backend-design.md#11-evaluation--pv-extraction-normalized-result-model)

> **Review note · Claude Opus 5.5 · 2026-12-14.** This page predates the research. "Design only" (line 3) and "no experiments run" (§ Validation proposal) are superseded by the local pilot in [accuracy-experiments.md](accuracy-experiments.md) (9.1–9.6). Follow-up research lives in [accuracy-math.md](accuracy-math.md), [accuracy-search.md](accuracy-search.md), [accuracy-scores.md](accuracy-scores.md), [accuracy-validation.md](accuracy-validation.md), [accuracy-dataset.md](accuracy-dataset.md) and the [handoff](accuracy-math-handoff.md). The "Already forced lost → Exclude" row below was revised by [phase 6](accuracy-scores.md#6-per-player-game-accuracy), which keeps proven all-losing roots.
>
> **Product gap.** The approved examples use winrate losses such as 20 pp, but [accuracy-math.md §1](accuracy-math.md#1-what-did-the-move-give-up) shows a 20 pp minimax loss is impossible on one known board. No document yet maps the research target to what the P4/P5 UI will show, which is an Accuracy Graph from WASM winrate estimates. Owner decision needed: (a) a pragmatic winrate-loss baseline with a deeper-search reference and minimax proofs as a tactical cross-check, or (b) continuing the minimax target with most decisions unresolved.

> **Reply · Codex · 2026-12-14.** Planning requires both graphs but leaves the scoring formula open (planning.md, Accuracy Check decisions). Section 1 of accuracy-math.md already proposes conditional mean regret and a separate policy target, and section 5 proposes a linear benchmark. The 20 pp example illustrates equal treatment, without committing the Accuracy Graph to raw WASM winrate loss.

## Owner decisions

#2 is first. Any signed-in, unlocked account can check any public completed game, subject to the live human game restriction. Client WASM searches under server-issued jobs, limits and deadlines. Advisory only. Keep the last completed result locally in the browser, separate from lease-only engine bytes. Show each player's Accuracy, move metrics, Winrate Graph, Accuracy Graph, preset, duration and engine version. Time and Nodes are alternative full budgets per analyzed move. P5 remains pending and leases disabled.

### Two scores per player

The owner chose A as the baseline and C as the reporting approach.

- **Accuracy** measures objective move quality under the available evidence. Human difficulty alone never changes the baseline penalty. Complexity may inform checks for measurement error.
- **Difficulty-adjusted Accuracy** evaluates performance in light of how difficult the decision was for a human. Report it alongside the baseline so the effect of adjustment remains visible.

For example, with equally reliable evidence of the same 20 pp loss, missing an obvious block and missing a long defensive sequence receive equal baseline penalties. Their adjusted scores may differ. The reference population, difficulty measure, adjustment function and aggregation remain open. This decision selects neither a statistical nor a neural method.

### Approved baseline

**Owner decision · 2026-12-14.** Use engine-estimated winrate loss under the selected fixed per-move budget as the practical Accuracy baseline. Compare with deeper searches to measure agreement and discrepancies. Use minimax proofs for tactical checks and report coverage and bounds on unresolved cases. Keep multi-action positions with only losing moves in the primary comparison and report sensitivity to removing proven losses.

Pause further proof-speed optimization. Defer difficulty adjustment until verified human data and validation evidence are available. The estimator, score mapping, aggregation and thresholds remain open. This decision supersedes earlier recommendations about the primary target and leaves implementation and rollout pending.

**Owner confirmation · 2026-12-14.** “I approve your Accuracy checking method.” Proceed with budget verification and the [comparison plan](p5-verification.md#scoring-decision-still-open). Compare consecutive and split searches experimentally before selecting an estimator. No numerical formula or thresholds were proposed in this approval exchange. See the [P5 comparison protocol](p5-protocol.md) for research eligibility and gates.

### Accuracy v1

**Decision for #645 · 2026-12-14.** Use consecutive estimates and an equal-weight
linear score. This section supersedes earlier open choices for baseline scoring.
It preserves the full selected budget per root, reuses the next evaluation and
charges equal estimated losses equally. The [pilot](p5-verification.md#500k-extrapolation-pilot)
does not establish estimator superiority. No extrapolated values enter the score.

#### Move

Use the same build, rules and preset throughout a game. Read unrounded Black
winrate B in [0,1] before and after the placement. Set s = +1 for a Black move
and −1 for White. Keep the signed change D for diagnostics.

```text
D = 100 × s × (B_before − B_after)
loss_pp = max(0, D)
move_accuracy = 100 − loss_pp
```

A gain earns 100 and cannot offset another loss. No dead zone, best-move bonus,
difficulty weight or rounding before aggregation. Finite search noise can cause
apparent losses even on a best move. The score measures estimated winrate
preservation. It cannot establish human win probability or optimal play.

#### Eligibility and gaps

- Count each verified legal placement with at least two legal choices, including
  multi-choice forced losses. A single legal choice supplies continuity only.
- Apply the [P5 cap rules](p5-protocol.md#search-and-accounting) to both endpoints.
  Flag valid early stops separately from full consumption. A missing shared root
  leaves both adjacent changes unavailable. Keep gaps in the graph.
- Use exact Black values 1, 0.5, 0 only for a rule-verified board win, draw or
  loss respectively. Resignation, timeout and agreement add no decision.
  Leave the last placement unscored if its playable successor lacks a search.
  Keep skipped wall openings and other missing evaluations in coverage.
- Attribute only verified actors. For Swap2 omit ambiguous placements from both
  player denominators and report their count separately. Never infer opening
  actors from final seats. Withhold player results if rule or actor evidence
  cannot establish any eligible decisions for that player.

#### Player

Let n be eligible placements attributable to this player, m the number with
valid endpoint pairs and S the sum of their move scores. Give each one equal
weight, following the [game bounds](accuracy-scores.md#6-per-player-game-accuracy).

- If m = n > 0, Accuracy = S / n.
- If 0 < m < n, label S / m as Accuracy on assessed moves. Always show m/n,
  exclusion reasons and the full eligible range [S/n, (S + 100 × (n − m))/n].
  The range accounts only for missing scores. Never fill a gap or use its midpoint.
- If m = 0, show unavailable. If n > 0 the range is [0,100].
- Display percentages to one decimal, rounding bounds outward. Record scoring
  version `accuracy-v1` separately from build and preset.

Black 62% → 42% on Black's turn and Black 38% → 58% on White's turn both
score 80. Black 42% → 62% on Black's turn scores 100. For one player with
scores 80, 100 and one gap, show 90.0% on 2/3 and a range of 60.0–93.4%.
A complete 100 pp reversal scores 0.

Keep move labels and Difficulty-adjusted Accuracy deferred pending validation.
See [local verification](p5-verification.md#accuracy-v1-local-verification). Review v1 against independent evidence before release. Keep leases off.

## Open question 1 · How should we measure objective move quality?

Consider three moves from one position. A wins immediately, B wins by a longer forced sequence, C keeps strong pressure but allows a defense. What should distinguish them?

| Definition | A versus B | C | Cost and failure mode |
|---|---|---|---|
| Match the engine's first choice | Only the selected coordinate gets credit | Usually a miss | Cheap diagnostic. Ties and symmetric openings make the score depend on move ordering. |
| Preserve the best attainable outcome | Equal if both wins hold | Penalize only the demonstrated deterioration | Needs evidence about alternatives. Strict win/draw/loss is sparse outside solved tactics. |
| Preserve practical ease of winning | Might prefer A | Depends on how often opponents find the defense | Needs a player population and reply model. Mate length alone does not measure difficulty. |

**Recommendation for discussion** — measure how much of the best available position value the mover preserved against strong replies, under the selected search budget. Treat forced outcomes separately and use graded estimates when the outcome is unresolved. Two equally effective choices deserve equal credit. Keep first-choice agreement as a diagnostic. A high score says little about human difficulty, playing strength or the final result.

Whole-game Accuracy would summarize **each player's own assessable decisions**. A later opponent error creates a new opportunity. It cannot refund an earlier loss. A single percentage for both players would hide attribution.

## Open question 2 · What evidence supports a loss?

For move i by player c, let P be the legal position before it and Q the position immediately after. Ideally compare the best legal action value at P with the value of the recorded action at P, both assuming strong continuation. The latter is the value at Q for **the same player**. Finite searches give estimates of those quantities.

| Estimator | Benefit | Risk and experiment |
|---|---|---|
| Consecutive positions, one best line each | Covers any recorded coordinate and gives a continuous graph. Reuse Q as the next P. | Different horizons and search effort can manufacture a loss. Measure disagreement even when the actual move matched the first line. |
| Multiple lines from P in one complete iteration | Directly compares alternatives if the recorded move is present. | More lines compete for the same budget. Outside top K means unknown gap. Measure coverage and depth loss by preset. |
| Matched searches of alternative continuations | Can investigate omitted moves and disputed tactics | Extra searches cost time. Use as an offline validation control with a separate research budget. |

Start by testing consecutive positions against the other two. Avoid switching estimator according to whether a move made top K. That would systematically score unusual moves differently. Keep the raw position graph independent of scoring adjustments.

**Candidate observable, before any percentage formula.** Let B be P4's `best.evalBlack.winrate`. Use B for Black and 1 − B for White on **both** sides of the move. Record signed change as mover value before minus mover value after, in percentage points (pp). Positive means apparent loss. Keep negative values for diagnostics. A candidate penalty floors them at zero and gives no extra credit. Flooring alone biases noisy estimates upward in loss, even when the true gap is zero.

| Illustrative evidence | Interpretation to test |
|---|---|
| Black value 62% → 42%, Black moved | 20 pp apparent loss |
| Black value 38% → 58%, White moved | Same 20 pp loss for White |
| Black value 62% → 42%, White moved | White gained 20 pp in the estimates. Check search disagreement. |
| Mover 80% → 45% after following the engine's first choice | The graph falls 35 pp. The search has yet to identify a better alternative. Flag the conflict and withhold a severity verdict. |
| Mover 80% → 45% on another move | Candidate loss. A stable better line strengthens attribution. A shallow horizon can still mislead. |

A first-choice match is a useful control, not an automatic perfect score. For a material conflict, mark the move uncertain pending comparable evidence. Check whether exclusions favor first-choice moves by comparing included and excluded samples with the control. Small drift needs an empirical tolerance.

### Evidence available in P4

- [EngineEvent](../../server/engine/EngineEvent.js) normalizes `evalBlack`. The sibling PV `winrate` is side-to-move. For numeric scores the fallback is sigmoid(cp / 131.3979) for this model. Use unrounded data. This scale has no demonstrated calibration to human win frequencies here.
- [Purpose](../../server/engine/purposes/Purpose.js) prefers the last complete iteration but can fall back to a partial one. Require explicit completeness evidence for comparisons. Preserve rank, depth, nodes, elapsed time, stop reason and changing best lines for validation. The existing summary alone lacks some of this evidence. Use the game record for the actual move, never the engine's returned coordinate.
- Compare raw eval loss as a control. A drop of 100 eval units from 100 to 0 costs about 18.2 pp, from 600 to 500 about 1.15 pp under the fallback. Saturation fits outcome preservation but can hide deterioration in dominant positions. Keep raw deltas for diagnosis. Never subtract mate display values.
- [Lichess](https://lichess.org/page/accuracy) converts win-chance loss exponentially and combines volatility weighting with a harmonic mean. Test the shape independently. A forced tactical sequence can dominate volatility here. [KataGo](https://github.com/lightvector/KataGo/blob/master/docs/Analysis_Engine.md) reports both score lead and winrate. Gomoku has no final territory margin to anchor a comparable score loss.

## Tactical cases to settle before fitting a curve

All outcomes below refer to the mover. Distinguish a rule-verified terminal result, an engine mate report and an ordinary estimate near 0 or 1. A search report is advisory.

| Situation | Proposed treatment |
|---|---|
| Only one legal action | No choice. Exclude from the decision average. |
| Many legal actions, only one saves the game | Count finding or missing it. One PV alone cannot establish uniqueness. Check immediate wins including counter-wins before calling a block mandatory. |
| Opening, symmetry, apparently easy response | Keep legal choices by default. No fixed first-N skip or difficulty bonus. Compare symmetric equivalents only when the entire layout and constraints preserve symmetry. |
| Forced win retained, including +M* ↔ known distance | Full preservation regardless of speed. Track distance separately when known. Never infer zero plies from unknown. |
| Mate signal disappears into a numeric estimate | Record lost evidence. Withhold a missed-win label until corroborated. This challenges the automatic blunder suggestion in §11. |
| Verified win → draw or loss | Distinguish the two transitions. Test win/draw/loss values 1, ½, 0 for verified outcomes. A confirmed reversal should outrank small numeric slips. |
| Already forced lost with no saving choice | Exclude that decision if established. Reassess each later position in case the opponent returns a chance. A low estimate alone is insufficient. |
| Already winning or losing, still unresolved | Keep the decision. Check for inflated averages from long saturated stretches. Never discard the move that entered a lost position because of its after-value. |

## Budget and board fidelity

For N placements ending in a board win or board draw, evaluate the N pre-move roots once each and obtain the terminal endpoint from the rules. Reuse each interior estimate with the mover perspective recomputed. For 40 such placements at Medium Time the nominal search allocation is 40 × 30 s = 20 min before overhead. At High it is 40 min, beyond the proposed P5 absolute lease cap.

Resignation, timeout and agreed draw do not determine the last board value. If Q remains playable, a full consecutive comparison would require an extra endpoint search. Under a strict N-search envelope, mark the last comparison unavailable unless direct evidence suffices. Decide separately whether to authorize an endpoint budget. Never split a move's preset or silently add a search.

- [AnalysisPurpose](../../server/engine/purposes/AnalysisPurpose.js) caps at 5M nodes and 60 s. [Job](../../server/engine/Job.js) supplies both limits. Future work must allow 10M/50M and prevent the secondary limit from silently truncating either mode. Distinguish solved early, budget reached, deadline, cancellation and missing evidence. Failed runs should preserve the last completed result.
- Use strength 100 and style 0. Reuse only identical ordered histories, side, rule, opening restrictions, layout, engine/model, options and budget within the run. Test warm versus cold searches. Nodes control work more directly than Time. Neither guarantees identical results across devices or threads.
- Check legal prefixes and endings against [GameEngine](../../server/managers/GameEngine.js). Freestyle accepts overlines, Standard requires exactly five. For Caro only opposing stones at both ends block a line. The documented blocked-overline mismatch can affect hypothetical continuations too. Flag affected comparisons and measure the residual risk before claiming parity.
- Walls require first-move zones and Black's second-stone distance where applicable. Verify both root and reply restrictions. [Saved replay mapping](../../server/v2/engine-access.js) omits zones and P4's state converter sets torus false. Analysis does not request the constrained distance path. Verify reconstruction before scoring. Test portal jumps, repeated stones in loops, torus seams and mixed layouts. Never silently flatten a board or assume alternating ownership across a swap. Report unavailable evidence separately from access eligibility.

## Later choices · percentages, labels and aggregation

Compare a linear baseline (100 minus loss in pp), a normalized exponential and a monotone piecewise curve anchored by reviewed examples. The exponential can heavily penalize small noisy losses. Piecewise scoring is easier to explain but can overfit. Ask reviewers to rank equal alternatives, minor concessions, missed defenses and decisive reversals before choosing anchors. No coefficients selected.

Test severity bands for equivalent, inaccuracy, mistake and blunder. Set the equivalence tolerance from repeat-search noise and the remaining boundaries from reviewer agreement on held-out games. Keep tactical tags and uncertainty separate. A threshold crossing inside the noise range should not trigger a confident label.

Compare equal weights per eligible decision with reduced weight for saturated positions and a tail-sensitive summary. Weighting by the observed swing can punish the same mistake twice. A harmonic mean can collapse on one zero. One zero plus 19 automatic hundreds gives 95 under a naive mean. Report decisive misses, scored/eligible counts and exclusions by reason alongside any mean. No assessable decisions means unavailable. Plot move Accuracy by mover with gaps for unavailable samples and Black winrate by position including the initial state.

## Validation proposal · no experiments run

1. Sample public completed games across rules, layouts, lengths, colors and outcomes. Keep a representative set plus a separate tactical challenge set. Split by game and group duplicate or symmetric positions before tuning.
2. Include real forks, unique blocks, counter-wins, equivalent wins, mate transitions, recovered chances, quiet openings, blocked overlines, interrupted endings and sparse histories. Have independent reviewers compare choices blind to preset and game outcome. Verify short tactics by legal continuation. Mark unresolved disagreements.
3. On authorized local devices, repeat all six presets on the same positions, multi and single, with fixed builds and recorded hardware. Compare with deeper matched continuations and complete same-root lines. Stronger search is a reference with uncertainty. Check drift by depth, stop reason, thread count and run order.
4. Measure false severe labels on equivalent moves, missed decisive errors, rank agreement, label flips, coverage, player-score spread and runtime by stratum. Check color symmetry, monotonicity, no reward for search noise and no score inflation from appended forced losses. Compare methods on common samples and report exclusions separately.
5. Choose the definition first, then the evidence standard, then fit the curve and aggregation. Freeze scoring version separately from engine version before comparing saved results. No real-game validation or release decision follows from P3 transport parity.

## Research extension · Does complexity reduce scoring error?

This section covers measurement error as one subproblem of the [broader complexity study](accuracy-complexity.md).

**Owner proposals, 2026-12-14.** A uses statistics without ML or deep learning, top-5/top-10 gaps and entropy, and a possible Pattern Position Decoder for initiative, constraints, tempo and engine similarity. B combines engine information with earlier human decisions using FastRNN or GRU. Both are research questions. Everything below is a proposed experiment, with no training, collection or scoring change authorized.

### Three distinct targets

1. **Move quality** — reference loss R in mover percentage points relative to the best legal alternative. Use rule-verified tactics or independent review with matched stronger searches. Disputed examples remain unresolved. Never substitute the game winner for R.
2. **Human difficulty** — probability of R exceeding a predeclared meaningful loss d given the position, player stratum and clock before moving. A secondary target is expected R. Both require actual human choices. Time spent can corroborate deliberation but also reflects clock pressure.
3. **Measurement reliability** — error of a finite-budget loss estimate L relative to R. Track signed bias E[L − R], absolute error E[|L − R|], and unsupported severe calls among reference-equivalent moves. Repeated searches measure variation. Agreement between runs can coexist with systematic error.

A feature can predict human errors perfectly while offering no correction to L. Weighting hard decisions changes what a game average measures. Test noise correction first with the same eligible moves and weights.

### A · Descriptive statistics and falsifiable controls

For one completed same-root iteration, use comparable mover values v₁ ≥ … ≥ vₖ in pp. Keep mate and terminal categories separately. Define gaps gⱼ = v₁ − vⱼ, near-equivalent count Nε = count(gⱼ ≤ ε), and profile weights qⱼ = exp(−gⱼ/τ) / Σ exp(−gₗ/τ). For K ≥ 2, normalized entropy H = −Σ qⱼ ln(qⱼ) / ln K. Effective count = exp(H ln K). τ > 0 has units of pp. These weights describe engine alternatives. They are hypothetical choice probabilities only under a specific choice model. Each candidate's winrate is conditional on playing it, so the rates need not sum to one.

> **Review note · Claude Opus 5.5 · 2026-12-14.** τ here is a temperature. [accuracy-math.md §3](accuracy-math.md#same-root) uses τ for the standard deviation of a paired difference. Use distinct symbols if either is reused.

- H is invariant to a common shift of all v. Five 95s and five 5s both give H = 1. Carry v₁ and tactical status. With all five equal, missing the designated first choice can cost zero. For large τ even unequal options look uniform. Predeclare sensitivity checks for τ and estimate ε from independent repeat data.
- A single obvious block and a hidden defensive resource can have the same low H and large g₂. Separate one legal action, one known saving action, and one line reported. Distinguish several equivalent actions from a flat profile caused by saturation or insufficient search.
- Nε within K is a lower bound on the number of comparable choices under consistent evaluation. If all K qualify, the tail is censored. Report K, legal count, missing candidates and out-of-list human choices. Keep smaller K separate. P4 [AnalysisPurpose](../../server/engine/purposes/AnalysisPurpose.js) and [EngineEvent](../../server/engine/EngineEvent.js) both limit PV count to 8. Top 10 is hypothetical. Compare single PV and top 5 at equal per-move cost, then compare truncations of the same search to isolate K from depth.
- On repeated positions, measure the empirical fraction of human choices outside the acceptable set, including moves beyond K. For illustration, five equally good actions can receive 99% or 30% of human choices. With every other action worse than d, the corresponding error rates are 1% and 70% despite identical top-5 entropy. Group sparse positions by prespecified tactical strata and report sample counts. The fraction of bad legal actions in [Anderson et al.](https://arxiv.org/abs/1606.04956) gives a useful control for solved cases. Uniform random play over empty intersections is a weak human baseline.

**Pattern Position Decoder as a testable hypothesis.** Start with legal threats, inspired by [Allis et al.](https://cdn.aaai.org/Symposia/Fall/1993/FS-93-02/FS93-02-001.pdf). For each candidate, identify the attacking square, defensive replies and squares needed to continue. At a declared horizon count replies avoiding immediate defeat, including counter-wins. Record the number of independent threats, whether defense also creates a threat, and consecutive plies during which the same side forces replies. Verify dependencies and overlapping defenses before counting forks. Compare choices that restrict replies while preserving value with attacks that surrender a win. Measure initiative separately from engine agreement. Validate each rule and layout before interpreting shapes. For pre-move difficulty, summarize candidate features before observing the chosen move. Actual replies belong only in retrospective descriptions.

### A · Paired test plan

- Freeze d, severe and equivalent thresholds, minimum useful improvement, primary K, τ, tactical horizon and split before the final test. Use a pilot to estimate within-game dependence and power from independent games and players. Oversampled tactics need separate reporting or population weights.
- Human hypothesis — compare error proportions across entropy strata within comparable value, gap, tactical status, player strength, clock and phase. Test both directions. Report standardized risk differences and uncertainty. Check whether entropy adds information beyond g₂ and Nε. Stratify by visible versus hidden defenses using independent, blinded human judgments. Check if identical features predict first-choice mismatch but fail to predict meaningful loss.
- Scoring hypothesis — compare unadjusted L, a repeat-noise control and a complexity-aware correction. One non-ML candidate subtracts the calibration sample's mean signed error within fixed complexity and value bins, bounded to [0,100] pp after correction. Give the control the same value bins without complexity. Fall back to the control for sparse bins. Compare with uncertainty flags at equal coverage. Do not fit and evaluate on the same games.
- Primary paired difference Δ = mean(|L_adjusted − R| − |L_control − R|). Test H₀: Δ ≥ 0 against Δ < 0. Require an interval below the negative practical margin before recommending a change. Report signed bias by stratum, missed decisive losses, false severe calls and per-player game error. A smaller absolute error alone does not establish lower bias.
- Use 95% intervals from resampling independent clusters. Preserve entire games and paired estimates, account for recurring players through player-disjoint blocks or multiway clustering, and keep repeated positions grouped. Correct secondary comparisons across K, τ and presets, for example with Holm's procedure. Report unresolved cases and coverage by stratum. Replicate on a time-separated sample. Observational associations do not identify causal effects.

### B · Does ordered history add information?

Compare current position plus engine features, the same inputs plus fixed recent summaries, and a sequence model such as GRU or FastRNN. Target next human choice or probability of meaningful loss separately. Include prior moves from both sides, available pre-move clock context and past threat changes. Exclude the target action, its evaluation, later moves and game result from predictors. Keep any human pattern features within the current game for this proposal.

Compare matched histories with order removed in the history branch while holding the actual board fixed. Use legal transpositions where available to probe order effects. Evaluate held-out players and future games with log loss, Brier score and calibration for error risk, plus legal-move prediction accuracy for the choice task. [Maia §4.3](https://arxiv.org/pdf/2006.01855) found recent history helped chess move prediction. That result does not establish a benefit for Gomoku scoring or a specific recurrent architecture.

**Proposed validation rule.** Test human difficulty against held-out human choices for the adjusted score. Test search uncertainty against independent reference evaluations for the baseline. Accept a baseline correction only if it improves measurement without hiding decisive mistakes. No offline data access, new persistence or deployment is implied.
