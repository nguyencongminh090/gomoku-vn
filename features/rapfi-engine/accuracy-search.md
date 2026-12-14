# Phase 3 · What a search trace can establish

Research proposal, 14 December 2026. All examples are synthetic. Retain the [phase 1 minimax target](accuracy-math.md) and the [phase 2 sampling limits](accuracy-dataset.md). The decision is whether a finite trace warrants a probability of loss. No search was run.

> **Review note · Claude Opus 5.5 · 2026-12-14.** "No search was run" predates [9.2](accuracy-experiments.md#92-do-cold-searches-repeat), where native Rapfi searches were run locally.

## 3.1 Convergence

Consider a decision drawn uniformly from eligible recorded decisions within one rule in a fixed period. This weights longer games more heavily. Fix its state, mover and action. Let T be either the optimal root utility or the utility of that action under optimal continuation, always for that mover. Treat the numeric engine output V as a candidate estimate on [0,1]. Its conversion to this scale does not establish that it estimates T. Analyze mate categories separately.

Fix configuration and a distribution over runs U (thread scheduling, cold or warm state, device and timing). At checkpoint d, among runs reaching a complete numeric report D_d, write

$$
V_d=T+b_d+ε_d,\quad b_d=E_U[V_d\mid D_d]-T,\quad E_U[ε_d\mid D_d]=0.
$$

Within this state the mean squared error is b_d² + Var_U(V_d | D_d). With deterministic replay the variance can vanish at any bias. Averaging signed errors across states can also conceal opposite biases. Estimate between-state mean squared bias only with references and adequate replication. For k independent identically configured repeats with known T, (mean V − T)² minus sample variance divided by k is unbiased for b². Negative estimates are possible. Repeats sharing a cache history need a different covariance calculation.

On runs reaching both checkpoints, the mean increment identifies a difference of biases for that common subset. Its variance is σ²_d + σ²_previous − 2 Cov(V_d,V_previous). A common error cancels. Changing the surviving sample can even reverse a trend. Report reach rates, solved exits and interruptions by checkpoint. Primary comparisons use the actual frozen budget and stopping policy including missing reports. Completed-depth curves on common survivors are diagnostic.

For any observed prefix v₁,…,v_D, a deterministic model with T=0 and biases v_d and one with T=1 and biases v_d−1 fit identically. Either can become exact at D+1 or persist arbitrarily longer in an unrestricted trace model. Even eventual convergence alone gives no finite error bound. This is an identification argument about summaries, not two outcomes of one known legal state. Exhaustive, sound minimax to terminal leaves on a finite tree would suffice. Selective depth has no such implication. A geometric tail bound |V_D−T| ≤ q|V_D−V_previous|/(1−q) follows by summing increments only if future absolute increments contract by q<1 **and** the limit is T. A flat prefix cannot establish either premise.

## 3.2 Stability and error

| Completed root reports through budget | Later discovery | Certified T | Final absolute error |
|---|---|---:|---:|
| .80, .80, .80, .80 | A forcing reply refutes every candidate | 0 | .80 |
| .15, .92, .32, .49 | Both sides can secure a draw | .50 | .01 |

These are possible observation patterns, not claimed game records. A stable principal variation (PV) can omit the same reply every time. Conversely, alternating between symmetric wins changes the first move with zero regret. Even two inaccurate values can give a perfect gap when their errors coincide. Test value error and regret error separately.

Freeze a four-completed-iteration window ending at the last complete iteration. Use total absolute variation divided by three, first-action switch count and successive common PV prefix lengths truncated at four plies. Mark short histories, truncated lines and numeric-to-mate transitions explicitly. Track the same action across ranks for action variation. Missing values are never zero changes.

Compare a frozen predictor of squared root error using final value, rule, phase, preset, achieved depth, nodes, device, threads, stop and completeness against the same predictor plus variation, then switches and PV features. On identical held-out certified roots compare squared prediction errors for the target (V−T)². Also test whether high variation predicts larger errors within prespecified budget/depth/value strata. Repeat for regret prediction under the [phase 9 protocol](accuracy-validation.md). A better risk forecast need not improve the estimated loss. Reject incremental usefulness if the paired upper limit fails the frozen improvement margin. A reversal of the directional contrast undermines the simple stability heuristic even if nonlinear features help. Conditioning on achieved depth describes prediction under that policy, without a causal interpretation.

## 3.3 Evidence audit

Read-only snapshot under Rapfi_V3_PTR/dev/rapfi/Rapfi. The SHA-256 of search/ab/search.cpp is 341cfbc63304063a2b6e604c5a096641a7a146b024c1f6ff9fa9693c23318994. References below concern this alpha-beta source. Binary parity and active evaluator are unknown.

| Location | Observation and consequence |
|---|---|
| search/ab/search.cpp 250–295, 324–331 | Previous values and PVs are copied. Each PV is searched and can be printed before sorting and before completedDepth advances. Time management observes internal changes. A printed line alone cannot certify a completed batch or reconstruct every internal switch. |
| Same file 453–534 | A result at or below alpha triggers widening on the low side (upper-bound direction), at or above beta on the high side (lower-bound direction). Three consecutive high failures can reduce effective depth by one. Retries can concern different trees. Do not intersect them as proofs. |
| Same file 818–856, 1022–1045, 1078–1094 | Cached static evaluation and search bounds interact. Candidate nodes accumulate even when a value becomes VALUE_NONE. Selective depth tracks PV plies and resets per line. At the horizon search may continue into VCF attack or defense. Node share describes work, not probability. A tactical line needs independent reply coverage. |
| eval/mix10nnue.cpp 933–939 and search/searchoutput.cpp 105–123 | A network value path has win/loss/draw outputs. Alpha-beta output converts a searched value to winrate. Subtracting this conversion from the corresponding score after rescaling cannot measure network disagreement. |
| [P4 event](../../server/engine/EngineEvent.js#L35) and [purpose](../../server/engine/purposes/Purpose.js) | Normalized events expose rank, count, depth, candidate and total nodes, time, line and evaluation. A sequence, if available, allows observed switches. A final summary can include partial data. No independent raw network head, retry windows, selective depth or per-action proof follows from these fields. |

A future instrumented study could compare a fresh static network expected utility W + D/2 with searched utility at the identical state, model and perspective, stratifying by tactical discoveries. Record actual window, effective depth, bound type, completion and candidate coverage if available. Test incremental value after final score and budget. Shared network errors can make both agree and fail. None of these extra measurements is assumed in the current baseline.

## 3.4 Statistical choices

Start with empirical frequencies in prespecified evidence cells. With representative exact labels they estimate cell risks. Frequentist paired block intervals quantify sampling error across independent blocks. Sparse cells may motivate a hierarchical multinomial model with rule and budget effects. A Bayesian posterior can express uncertainty under explicit priors on cell composition and verification, but unresolved strata can remain prior driven even with unlimited observations. Compare skeptical and diffuse priors against the identification bounds. Prefer bounds when the conclusion depends on the prior.

For a frozen predictor, calibrate the maximum absolute residual per exchangeable game block as in [phase 1](accuracy-math.md#6-prospective-validation-and-rejection-criteria). With sets of possible labels, using the largest residual over each set dominates the unknown true calibration residual pointwise. The same rank argument is conservative if all sets contain truth and latent block residuals are exchangeable with the new block. It may return every outcome. This adaptation of [split conformal prediction](https://arxiv.org/abs/1905.03222) gives marginal block coverage, never a probability for a particular move. A temporal shift can break exchangeability.

Prefer a fixed final analysis. For continuous monitoring of independent equal-weight blocks with bounded paired differences in [−1,1] and constant conditional mean, allocate α_t = α/(t(t+1)) at look t. [Hoeffding](https://doi.org/10.1080/01621459.1963.10500830) and a union bound give simultaneous two-sided radii √(2 log(2/α_t)/t) for cumulative means. More efficient [confidence sequences](https://arxiv.org/abs/1810.08240) also require justified process assumptions. Neither argument applies to an evolving PV as repeated unbiased measurements. Changing the engine stopping policy requires fresh evaluation.

## 3.5 Loss probabilities

Let S_i be the feasible set of regrets from independent certificates. For threshold r in {½,1}, average the indicators min S_i ≥ r and max S_i ≥ r with the same positive population weights within an evidence cell. These bound p_r. The gap equals the weighted share straddling r. The endpoints are attainable together under unrestricted independent completions. Shared states or legal constraints can tighten them.

For ten equally weighted decisions with four {0}, two {½}, one {1}, two {0,½} and one {½,1}, p_half lies in [.4,.6], p_full in [.1,.2] and mean regret in [.25,.40]. Exact cases alone give 2/7 mean regret. Random selection for audit cannot remove subsequent selective resolution. With no informative labels, identical traces admit all zeros or all ones. A known win for the played action fixes both events false. A proven winning rival and proven losing action fix both true.

Estimate point risks only with sufficient representative labels for each event or a defended model such as conditional independence of resolution and event given recorded covariates with positive resolution probability and standardization to the target. This assumption is doubtful for tactical proofs. Carry the sets into [reference design and scoring](accuracy-scores.md) and test both endpoints on held-out evidence.
