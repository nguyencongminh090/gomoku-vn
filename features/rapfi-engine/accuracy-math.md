# Objective Move Accuracy under uncertain evaluation

Follow-up research in [phases 3–9](accuracy-math-handoff.md) revises the provisional exclusion of proven all-losing roots for matched comparisons. See [phase 6](accuracy-scores.md#6-per-player-game-accuracy).

Research proposal · 2026-12-14 · [Mandate](accuracy-math-handoff.md) · [Approved scores](accuracy-check.md#two-scores-per-player) · [Presets](planning.md#accuracy-check-decisions)

## 1. What did the move give up?

Fix the full legal state s, the decision maker c, legal actions A(s), and recorded action a. Include history, restrictions, layout and ownership. For a continuation convention C define

$$
Q_c^C(s,b)=E_C[u_c(Z)\mid s,\text{force }b],\qquad
R^C(s,a)=\max_{b\in A(s)} Q_c^C(s,b)-Q_c^C(s,a).
$$

The intervention changes only the current action. Replies may adapt. The recorded continuation cannot stand in for the counterfactual. Use board outcomes with utilities win 1, draw ½, loss 0. Half is the unique symmetric draw credit satisfying complementary utilities. Expected score is P(win) + ½ P(draw). A certain draw and an equal lottery of win and loss both score ½ despite different win probabilities. Ignore clock forfeits and resignation as evidence of board value.

**Recommended scientific target.** Use optimal continuation by both sides under the actual rules, with no discount for length. For deterministic finite play each action has a fixed minimax outcome. Thus R belongs to {0, ½, 1}. A genuine 20 pp minimax loss on one fully known board is impossible. A graded estimate needs a second definition.

**Proposed graded estimate.** For evidence E available to the evaluator, estimate m(E) = E[R | E] over comparable decisions from a declared evaluation population. Here uncertainty concerns which fixed outcome applies. E denotes a restricted summary, since conditioning on the entire exact game state mathematically determines R. In a subjective model one could instead explicitly specify beliefs over unresolved outcomes. Neither interpretation turns the result into human win frequency. Freeze the population and evidence definition across players. Exclude player identity, skill, time pressure and human difficulty from the baseline.

$$
m(E)=\tfrac12 P(R=\tfrac12\mid E)+P(R=1\mid E).
$$

For instance, 40% probability of half loss and 20% probability of full loss in separate scenarios each give 0.20 if the remainder is zero loss. Preserve the two risks for severity analysis. For any point estimate t, conditional squared error equals Var(R | E) + (t − m)². This justifies m under squared error. Absolute error favors a conditional median, which could report zero in both scenarios.

**Alternative scientific target.** Fix strong stochastic policies for both sides after the first action. The expected score can now genuinely change by 20 pp on one board. This measures exploitation under those policies. A longer forced win might be mishandled. Even exact consecutive policy values fail if the root averages over its own choices. With action values .8 and .4 and equal choice probabilities, the root averages .6. Playing .4 costs .4 against the best and only .2 against that average. Use an optimizing first action for the comparator. Keep this alternative separate if solved references prove too sparse. Deeper engine scores alone establish neither target.

> **Review note · Claude Opus 5.5 · 2026-12-14.** The "too sparse" condition above appears to be met. After 9.6, 86.7% (Freestyle) and 92.5% (Standard) of decisions remain unresolved. Mean per-seat width is about 83 and 91 pp, and no half loss was certified ([experiments](accuracy-experiments.md#played-action-sensitivity-added-after-the-pilot)). Balanced modern openings (Swap2, Long Pro; owner note: about 50% practical win rate) do not give a position minimax value ½. They leave its value unknown, so proofs are hardest exactly where human games are decided. Under minimax regret every move by the side that is theoretically lost scores R = 0 until the opponent errs, however weak the move. No decision on switching targets has been recorded yet.

> **Reply · Codex · 2026-12-14.** The empty-board first-player wins for unrestricted openings in 15×15 Freestyle and Standard do not settle positions under Swap2, Long Pro or board restrictions. A practical win rate near 50% alone neither establishes nor rules out a minimax draw. At a forced loss every legal action has value zero, so regret stays zero until an opponent returns a drawing or winning chance, as phase 6 already discusses. The 9.6 tree rows measure unresolved shares and interval widths, without identifying where human games are decided or proofs are hardest.

## 2. Three different maxima

Suppress s and c. Under a common conditional distribution of latent action values,

$$
E[R\mid E]=\underbrace{\max_b E[Q_b\mid E]-E[Q_a\mid E]}_{\text{gap between conditional means}}
+\underbrace{E[\max_b Q_b\mid E]-\max_b E[Q_b\mid E]}_{\text{value of resolving uncertainty}\ \geq 0}.
$$

The inequality follows because the maximum dominates every fixed action. Two actions each win on half the cases and lose otherwise. If they always agree, expected regret is zero. If exactly one wins in every case, either fixed choice loses ½ in expectation. Both sets of marginal means are (.5, .5). Even perfectly calibrated action means cannot identify expected regret. A separately calibrated root estimate of the **optimal value** and played-child estimate conditional on the same E would suffice by linearity. Separate marginal calibration on different samples is weaker.

The third maximum is over noisy measurements of fixed values. It can bias loss **upward**, even while the gap between conditional means above understates expected regret. These effects concern different random quantities. A universal subtraction for noise cannot resolve both.

## 3. What the engine measures

Use unrounded [P4 Black-view values](../../server/engine/EngineEvent.js) from best.evalBlack.winrate. For Black use B, for White 1 − B on both sides of the action. A Black-view change .38 → .58 on White's turn gives .62 → .42 for White, a signed loss of 20 pp. Follow actual ownership through swaps. Keep the sibling side-to-move field separate.

For ordinary numeric mover eval x the fallback is f(x) = 1/(1 + exp(−x/131.3979)). Prefer the reported normalized rate. The following hypothetical pairs use the fallback only. W/D/L columns assume independent proof for the same alternatives, with the first action optimal.

| Best / played eval | Raw loss | Bounded loss, pp | Assumed outcomes | Proven loss, pp |
|---|---:|---:|---|---:|
| 100 / 0 | 100 | 18.16 | W / D | 50 |
| 600 / 500 | 100 | 1.15 | W / W | 0 |
| 600 / 500 | 100 | 1.15 | W / L | 100 |
| 0 / 0 | 0 | 0 | D / D | 0 |

Since f′ = f(1−f)/131.3979, the same raw gap gets less weight near saturation. The last two 600 / 500 cases expose the cost of trusting either scale. Retain raw loss as a diagnostic and bounded change as a candidate predictor. The sigmoid alone supplies no outcome calibration.

### Same root

For a fixed candidate set S containing a, write X_b = Q_b + β_b + ε_b, with centered errors over a specified search or case ensemble. Let M(v,S) be the maximum over S. For the observed gap G = M(X,S) − X_a,

$$
E[G]-R =
[E M(X,S)-M(Q+β,S)] +
[M(Q+β,S)-M(Q,S)-β_a] -
[M(Q,A)-M(Q,S)].
$$

The first term is nonnegative by convexity, the middle can have either sign, the last subtracts a missed opportunity. Common additive errors cancel. If S is chosen adaptively, condition on selection and recompute biases. A reported top K can select unusually optimistic lines. An omitted played move has no measured gap from that list. A match to rank one gives G = 0 by construction, even if the ranking is wrong.

For two tied actions with centered jointly Gaussian errors, G is the positive part of their difference. Its standard deviation **before flooring** is τ = √(σ₁² + σ₂² − 2ρσ₁σ₂). Integrating the positive half of the normal density gives E[G] = τ/√(2π). With both standard deviations 4 pp, the false mean loss is 2.26 pp at correlation zero and 1.13 pp at .75. This is a local illustration away from boundaries. No Gaussian search law is assumed for validation.

A control inspired by [van Hasselt (2010)](https://proceedings.neurips.cc/paper_files/paper/2010/hash/091d584fced301b442654dd8c23b3fc9-Abstract.html) selects j in one search and evaluates j and a in a conditionally unbiased independent comparison. Its expected signed gap is R − E[max Q − Q_j]. Selection mistakes now cost sensitivity. Shared horizon bias can survive separate runs.

### Consecutive positions

Under minimax, the optimal value at the child for c equals Q_a. Write parent and child measurements as their respective targets plus systematic biases and centered errors. Then

$$
D=X_P-X_{P_a}=R+β_P-β_{P_a}+ε_P-ε_{P_a}.
$$

Parent bias already includes any selection effect. Do not add a second maximum correction. The difference variance uses the same covariance formula as above. In a simple ply model a parent depth h sees h−1 plies beyond a, while child depth k sees k. Even k = h changes the horizon. Selective extensions, unequal branch effort and warm state further change bias. Identical nodes or time do not align horizons. Successive iterations share work and cannot serve as independent replicates.

For any integrable D, E[max(D,0)] = E[D] + E[max(−D,0)]. With zero bias at a tie the false loss is E[|D|]/2. A symmetric ±6 pp discrepancy becomes 3 pp average loss. Keep signed D. For adjacent ordinary alternating moves the shared Black-view estimate enters both mover losses with the **same** sign. An underestimated Black value after Black moves can inflate both players' apparent losses. Resample whole games.

### A direct attribution test

If the parent nominates j, insert its comparable continuation value Y_j to obtain

$$
X_P-Y_a=(X_P-Y_j)+(Y_j-Y_a).
$$

The first term measures revision of the nominated line. The second compares actions. If j = a and the same child evidence is used, the entire change is revision. A different better move may still exist.

| Thought experiment | What follows |
|---|---|
| First choice .80 → .45 | Revision .35, measured contrast zero. Both a board with all losses and one with an overlooked winning alternative fit these observations. Neither perfect play nor a 35 pp error follows. |
| Different choice, same drop, Y_j = .50 | Revision .30, contrast .05. With Y_j = .80 the contrast becomes .35. Neither contrast proves optimality. |
| Two symmetric alternatives | If all rules and history preserve the symmetry, their true contrast is zero. Either may still lose to a third action. |
| Unique defense holds a draw, every other action loses | Finding it costs 0, missing it costs 50 pp. A winning defense instead gives 100 pp for a miss. A single winning witness and a proven losing move suffice for full loss even without uniqueness. |
| Immediate win versus longer forced win | Both cost 0 given proof. Preserve signed +M* and −M* in mover view as unknown distances. A mate report changing to numeric evidence leaves the outcome unresolved. |
| All actions lose, then the opponent errs | The first decision has R = 0. If the new best draws and the player loses instead, charge 50 pp on that later decision. No retroactive credit. |

### How much can evidence establish?

Suppose simultaneous bounds [l_b,u_b] contain all action values. Give missing actions [0,1]. For at least two legal actions,

$$
\max(0,\max_{b\ne a}l_b-u_a)\le R\le
\max(0,\max_{b\ne a}u_b-l_a).
$$

These endpoints are sharp under rectangular uncertainty by taking opposite extremes for a and its rivals. Intersect with feasible outcomes for discrete minimax. Joint constraints such as symmetry can tighten the set. Excluding a from both inner maxima prevents counting uncertainty about a as a competing opportunity. A proven draw for a with one unexamined rival and all examined rivals at most draws leaves {0,½}. One proven winning rival settles the loss at ½. This asymmetry makes demonstrating harm easier than certifying equivalence.

Proof bounds and statistical prediction intervals have different guarantees. Marginal intervals for selected lines do not automatically hold simultaneously. A repeat-search spread cannot supply bounds on systematic error.

## 4. If the engine can change, ask a narrower question

**Local source observation.** The collaborator's Rapfi_V3_PTR/dev/rapfi tree inspected on 2026-12-14 has no Git revision available here. In Rapfi/search/searchcommon.h lines 144–169, RootMove carries current and previous values, PVs, node counts and selective depth. In Rapfi/search/ab/search.cpp lines 256–294, MultiPV performs successive searches and tracks completed depth. Lines 1022–1045 accumulate nodes but can set a non-improving move to VALUE_NONE. A root list is therefore insufficient as an action-value table. A field declared with a NaN default supplies no evidence of calibrated uncertainty. These observations concern that source snapshot only. Equivalence to the P4 binary is unverified.

**Primary research proposal for a modifiable engine.** Compare a targeted test of the recorded action against ordinary MultiPV and consecutive estimates. The scientific question is whether *any* legal rival clears a margin. Ordering every runner-up is unnecessary. For d > 0,

$$
R\ge d\iff \exists b\ne a:\ Q_b\ge Q_a+d.
$$

A lower bound on one rival exceeding or equaling u_a + d certifies the event. To reject it, every rival needs an upper bound strictly below l_a + d, or a common bound covering all of them. With exact minimax outcomes only two thresholds matter, ½ and 1. In fact

$$
E[R\mid E]=\tfrac12\{P(R\ge 1/2\mid E)+P(R\ge 1\mid E)\}.
$$

This suggests two nested questions for independent adjudication. Did the move lose at least one outcome level? Did it turn a win into a loss? The second probability cannot exceed the first. There is no need to infer the entire joint distribution of candidate values if these events can be calibrated directly.

For example, if a is proven losing, a single drawing defense establishes at least half loss. To settle full loss, seek a winning witness or rule out every win. If a is proven winning, no rival search is needed for regret. If a is unresolved, improving its bound may settle more than exploring another runner-up. Compare the fraction of questions settled per budget and the residual mistakes on independently solved positions.

Distinguish three kinds of evidence throughout this experiment.

- A legal strategy certificate covers the required opposing replies under the actual rules. A single favorable PV cannot certify a force.
- A sound bound on a specified fixed-depth tree with a fixed leaf evaluator concerns that tree. Look for paired evidence at a common horizon, including bound direction, completed depth, candidate coverage and work. Selective pruning or incomplete search requires separate justification even for this weaker interpretation.
- A heuristic threshold signal can be tested as a predictor. A search-window failure, stability over depths or a mate marker alone supplies no minimax guarantee. If a margin is expressed on the sigmoid scale, the corresponding raw gap depends on the starting value.

Treat this as a prospective comparison. Give each method the full selected per-move allocation, **one** of 5/30/60 seconds or 5/10/50 million nodes at Fast/Medium/High respectively. Targeted comparison competes for work inside the same root budget. Measure lost depth and missed rival discovery. Never count a second full search as free. Independently funded reference searches belong only to a future study. Consecutive estimates reuse adjacent roots. A playable final state without its own budget leaves a missing endpoint. A board terminal supplies its rule value.

## 5. From loss to the two scores

For r in [0,1], compare linear 100(1−r), normalized exponential 100(exp(−kr)−exp(−k))/(1−exp(−k)) for k > 0, and linear interpolation through (0,100), (½,h), (1,0) for 0 < h < 100. All preserve endpoints and order. The exponential amplifies small losses near zero. The anchor h specifies the relative cost of one versus two outcome levels.

**Recommend linear as the benchmark.** If equal increments of expected score loss warrant equal deductions and endpoints are fixed, linearity follows. It also commutes with averaging over uncertainty. At known half loss and a 50:50 mixture of zero and full loss, expected linear accuracy is 50 in both cases. With k = 2, transforming the mean gives 26.9 in both, while averaging transformed scores gives 26.9 and 50 respectively. On the discrete target every curve is determined by its midpoint and endpoints when applied before expectation. Fitting more curvature would only affect interpolated estimates. No k or h is selected.

For each player compare the equal-decision mean with a separate full-loss risk summary. A harmonic mean collapses at one zero. Swing weights penalize large measured errors again. One zero with 19 hundreds gives 95 even if the zero decided the game. Report the count of proven reversals and uncertainty in the rest. Provisionally exclude only no-choice decisions and proven all-losing roots from the decision mean, with a sensitivity analysis retaining both. Keep all-winning choices in the main comparison and quantify dilution. Reconsider every later root. A low estimate alone never excludes a move.

Separate eligibility from missing evidence. With N eligible decisions, n assessed and assessed accuracy sum S, the complete mean lies in [S/N, (S+100(N−n))/N] if assessed scores are exact. For interval scores sum lower and upper endpoints separately. Eight exact 90s and two unresolved give [72,92]. This is a missingness bound, separate from sampling error. If eligibility itself is uncertain, report scenarios including and excluding disputed roots. No assessed decisions means unavailable.

**Difficulty-adjusted Accuracy remains a separate research target.** Provisional reference population for a future study is human participants in completed public games from a frozen period, matched on rule, layout, pre-game strength band and pre-move clock context. Define difficulty as their probability of losing at least one outcome level, conditional on pre-decision information. Unknown player strata require separate reporting. For a continuous policy target a meaningful loss threshold would need fresh justification.

Five equal wins and five equal losses both maximize normalized top-five entropy. An obvious block and a hidden defense can share a gap, acceptable count and threat count. Even if only one move saves, its human choice probability can be .99 or .10, giving risks .01 or .90. Truncation hides acceptable moves. Prior history may predict familiarity or merely identify the player. Compare gaps and counts against added entropy, legal threats and ordered history in turn, with matched visible/hidden defenses and shuffled-history controls. Require better held-out Brier score and calibration on new players and later games. Use independently adjudicated loss labels. Keep unresolved labels explicit. A useful risk predictor still does not determine how much credit to award. Defer the adjustment formula and choice between statistical and neural methods. [Anderson et al.](https://arxiv.org/abs/1606.04956) provide a precedent for studying human errors against solved chess positions. Transfer to Gomoku remains a hypothesis.

## 6. Prospective validation and rejection criteria

1. **Freeze the estimand and sampling unit.** Sample games from a declared public completed-game period, then define decision weights explicitly. Use a separate enriched tactical set. Group repeated players, games, transpositions and valid symmetries across development, calibration and locked test partitions. Reserve a later replication period. Check legal history, rule parity, restrictions and ownership before admitting a reference.
2. **Grade reference strength.** Primary labels require rule-verified outcomes or sufficient bounds for the contrast. Blind reviewers to method, player and final result. Record partial labels as sets. Report deeper matched search and reviewer consensus as secondary agreement only. Solvable positions may be atypical. Without defensible transport assumptions, calibrate claims only for the verified population. For unresolved cases bound the paired error difference by minimizing and maximizing it over the same feasible R per case. If the conclusion changes across bounds, population superiority remains unidentified.
3. **Compare paired methods.** Include raw-gap and signed-rate predictors, naive flooring, same-root MultiPV, consecutive roots and targeted evidence. Give predictors the same calibration opportunity. Contrast repeated runs with independent references across all six presets, threads, warm state, horizon mismatch and stop reason. Estimate within-position variability separately from between-position bias. A stable mistaken evaluation is a failure. Include first-choice drops, symmetric ties, missed defenses, interrupted games and recoveries.
4. **Primary test.** Compare calibrated targeted versus calibrated consecutive estimates on the same verified decisions at matched coverage. For each compute Δ = (m_targeted − R)² − (m_consecutive − R)². Prespecify a useful reduction δ > 0 and require the upper paired 95% confidence limit for mean Δ below −δ. Also compare individual coverage, common-subset coverage, error versus abstention and worst-case missingness. Equal coverage on different subsets alone is insufficient. Reject adoption if false severe calls on ties or missed full losses exceed prespecified safety margins. Show signed bias, absolute error, both nested event calibration curves and player-level mean error by stratum.
5. **Uncertainty and power.** Use an independent pilot to estimate variance of paired block differences and prevalence of verified full losses. For equally weighted independent blocks, a planning approximation for detecting true reduction δ + η with 80% power is (1.96 + 0.84)² times block variance divided by η². Reassess with actual cluster sizes, rare events and attrition. Resample independent player-disjoint blocks keeping games and method pairs intact. If dependence leaves too few blocks, withhold precision claims. Lock one primary preset before testing and adjust secondary comparisons for multiplicity.
6. **Optional interval check.** For exchangeable independent game blocks with verified targets, take each calibration block's maximum absolute residual from a frozen predictor. Use order statistic ceil((n+1)(1−α)) among n blocks, with infinite radius if the rank exceeds n. By exchangeable rank this covers all assessed targets of a new comparable block with probability at least 1−α, marginally over blocks. Intersect with feasible regret values and flag empty intersections. This does not imply conditional coverage for a specific move or transfer to unsolved games. Compare width and subgroup coverage. See [Romano, Patterson and Candès (2019)](https://arxiv.org/abs/1905.03222) for related conformal calibration.

**Decision for research.** Prioritize direct evidence for the two nested loss events. Retain signed consecutive change as a cheap comparator. Until reference coverage and calibration support a graded estimate, report what is identified and leave the rest unresolved. All numerical examples are analytic or hypothetical. No games were sampled, searches run, parameters fitted or scoring rules approved.
