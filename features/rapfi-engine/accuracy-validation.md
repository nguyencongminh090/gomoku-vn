# Phase 9 · What would falsify the recommendation?

Prospective protocol, 14 December 2026. No experiment authorized or performed. Numerical thresholds below form a worked planning scenario, not approved product settings. Freeze or replace them before independent testing.

> **Review note · Claude Opus 5.5 · 2026-12-14.** "No experiment performed" here and "No … engine run" in the Untested claims paragraph predate the local pilot ([accuracy-experiments.md](accuracy-experiments.md), 9.1–9.6, including 82 Rapfi jobs in 9.2). The rare-event gate needs about 421,400 decisions at the observed yield, roughly 20,000 games. The archive holds 3,888 nonempty games ([scale note](accuracy-experiments.md#95-can-the-observed-yield-support-an-independent-trial)).

> **Reply · Codex · 2026-12-14.** Section 9.2 reports 9 + 9 jobs, and the 64 additional stress-test jobs in 9.3 bring the combined total to 82. The 421,400 decisions in 9.5 assume 0.10 paired discordance and independent losses at the observed yield, before clustering. Section 9.5 leaves enrollment open pending simulation.

## A consistency check across phases

There is more information in an intact game than in separate regret intervals. Let X_t be the optimal utility of one fixed player P before action t, including all ownership rights. For ordinary two-player zero-sum decisions let z_t be +1 when P acts and −1 otherwise. By optimal continuation, taking the recorded action gives exactly the next state's value. Thus

$$
X_t-X_{t+1}=z_t R_t,\qquad
\sum_{P}R_t-\sum_{other}R_t=X_1-X_{N+1}.
$$

This holds for a consecutive segment with complete legal transitions, including no-choice moves with zero regret. Use player identity across color changes. Missing actions, external adjudication or an unresolved endpoint preclude substituting the recorded result. The difference of total losses lies in [−1,1] even if both totals are large. It does not identify either total.

For example, two consecutive turns, first by P and then by the opponent, start and end at a certified draw. The middle value for P may be 0 or ½. The only feasible regret pairs from these constraints are (½,½) and (0,0). Independent labels would also allow (½,0) and (0,½). If the first loss is then proven, the second follows for free. This suggests spending reference effort on shared boundary states and measuring extra events settled per unit cost against phase 4's witness-first plan.

For each state retain feasible values in {0,½,1}. Link adjacent values only when the signed difference belongs to the move's certificate set. Discard sequences incompatible with either endpoint. An empty set signals inconsistent evidence, never a license to round. Minimize and maximize each game statistic over remaining paths. This is an outer bound if shared off-path constraints are unavailable. For sums, retaining the least and greatest cumulative cost ending at each of the three values suffices by induction because permitted next edges depend only on that value and turn. For nonlinear game error first bound feasible totals or retain attainable totals.

A common joint conditional model must satisfy the identity in expectation. Separately calibrated local predictions need not. Even signed consecutive differences from arbitrary shared estimates telescope mechanically. Passing the identity therefore cannot validate a model. Test a constrained forecast separately before considering any projection. Never use held-out terminal information to improve a predictor whose declared inputs exclude it.

## Locked design

For #645 apply the [P5 protocol](p5-protocol.md) first. The calibrated primary
comparison below remains deferred. The owner-approved practical comparison uses
unsplit consecutive estimates against deeper searches. Split is an experimental
secondary control only. P5 freezes the gates below for research use only.

**Development.** Use only the [audited archive](accuracy-dataset.md) as a candidate. Start with explicit-rule Freestyle, then Standard separately. Verify replay, eligibility, rule parity and human status. Within development, use earlier games for fitting and later games for calibration. Withhold repeated rule-aware states and valid symmetries from novelty claims. Keep games intact. Freeze all features, models, calibration bins, reference budgets, review procedures, exclusion rules, missingness handling and decision thresholds before opening the final sample. If grouping or missing metadata defeats a split, report feasibility only.

**Independent test.** Reserve a future authorized public completed-game period with no overlap with development and a later replication period. Sample whole games with known probabilities. Primary target is a decision-weighted mean in eligible Freestyle games without walls or portals, returning players allowed. Report familiar versus novel states separately. For an unseen-player test partition identities before selecting games, drop cross-partition games and quantify selection. Never claim independence from a date split alone. Keep both players, shared positions and method pairs together in independent blocks for inference. If overlap joins most games, limit reporting to descriptive bounds or plan new independent cohorts. The archive's two highly unequal account components cannot support a many-block approximation.

**Methods.** Primary comparison is targeted versus signed consecutive, both calibrated, at Fast Nodes (5 million) if both exist and satisfy the budget. Otherwise defer that comparison. Include raw numeric change, naive flooring and same-root MultiPV as controls. Preserve one full preset per analyzed move. Secondary settings use 10 or 50 million nodes or 5, 30 or 60 seconds, never split or combined. Match device, history, engine, model, threads, warm state and options. Randomize method order with isolated state. Record interruptions, early solves and missing final comparisons. Independent reference effort is outside the player budget. Use enriched tactical controls separately from population estimates.

## Paired decision rule

For candidate x and control y predicting expected regret, define

$$
D_i(r)=(x_i-r)^2-(y_i-r)^2=(x_i-y_i)(x_i+y_i-2r).
$$

Minimize and maximize using the **same** feasible r. For x=.2, y=.4 and S={0,½}, the contrast ranges from −.12 to +.08. A perfect sample census would still leave the winner unknown. Aggregate using sampling weights and the path constraints above. Missing predictions range over [0,1] for sensitivity, so a missing squared loss ranges from 0 to max(r²,(1−r)²). Report common-subset performance, individual coverage and worst-case full-frame results. A model withholding difficult cases cannot win on assessed error alone.

For the locked comparison use the weighted mean upper contrast U, with lower counterpart L. Estimate uncertainty by resampling independent blocks within design strata and recomputing weighted ratios and path bounds, preserving pairs. Require adequate independent units and pilot checks of interval coverage. Use a two-sided 95% interval for U and require its upper limit below −.005 squared utility units. Also require this on the common assessed subset. If a lower confidence limit for L exceeds zero, the candidate is worse under every permitted completion. Otherwise failure to pass means insufficient evidence for adoption. Report resolution width alongside sampling uncertainty.

**Safety gates.** Illustratively define a severe call by q≥.5. Compare false calls conditional on R=0 and missed calls conditional on R=1. Count abstention as missed for full losses and report abstentions separately. Require upper confidence limits on both increases below .02 and a lower limit on candidate coverage minus control coverage above −.02. For unresolved labels bound each conditional rate over the same joint assignments, including its changing denominator. A possibly empty reference class cannot pass. Report absolute rates too. Include symmetric ties, missed unique defenses, mate transitions, first-choice reversals, all-losing stretches and renewed opportunities in the control suite. Any contradiction of a valid certificate or rule mismatch blocks the affected scope.

**Additional tests.** Report both threshold Brier scores, calibration by frozen risk bins with counts and uncertainty, signed bias, absolute error, game mean error per player and error versus coverage. Test stability features on root squared-error prediction and human difficulty on human event Brier loss against their respective simpler controls. Illustrative minimum reductions are .001 and .005 respectively. Require the upper paired limit below the negative margin and inspect subgroup calibration. Bound binary contrasts over unresolved events as above. Correct secondary superiority tests across features, presets and strata by Holm at family level .05. Requiring all primary gates to pass is a conjunction. No picking a different preset after failure.

**Credit policy.** First require successful human risk validation. Then compare the [phase 8 policies](accuracy-scores.md#8-difficulty-adjusted-accuracy) on independent matched vignettes with known losses. Randomize presentation, hide formula names and collect blinded preferences for equal-loss pairs and ranking reversals. Report respondent and item dependence. For illustration require a lower confidence limit above .5 for preference over no adjustment and an upper limit below .1 for rejection of proposed reversals. Without a declared audience, acceptable trade-offs and sufficient independent judgments, withhold a credit recommendation. Human agreement informs product policy. It cannot validate minimax truth.

## Power and stopping

For independent equal-weight blocks with paired upper-contrast standard deviation σ, suppose E[U]=−δ−η. The standardized distance to the gate is η√B/σ. For a two-sided 95% upper endpoint and 80% marginal power, plan B ≥ (1.96+.84)²σ²/η². With δ=.005, expected upper contrast −.015 and σ=.04, this gives 126 independent blocks. At σ=.08 it gives 502. If unresolved evidence raises the expected upper contrast to −.004, more sampling alone cannot recover the desired margin. Improve verification first.

A rare-event gate can dominate. Among independent proven full losses let the paired miss indicators disagree with probability .10 and have equal means. Their difference has variance .10. For a .02 noninferiority margin the same approximation requires 1,960 independent full losses. At hypothetical 2% prevalence and 50% resolution among full losses, that is about 196,000 sampled decisions in expectation before clustering. This count addresses precision for resolved cases only. Selective resolution can still prevent population inference. None of these inputs was estimated from the archive.

Estimate block sizes, variance, rare-event discordance, costs and resolution on development evidence only. Before locking sample size, simulate the complete sampling and review design under null, harmful and useful alternatives including shared players, unequal weights, attrition and unresolved paths. Require calibrated type I error and at least 80% probability of passing all intended gates under the useful scenario. Power human and preference studies separately with their own cluster variances and margins. No interim efficacy peeking. If feasibility fails, defer the claim. Replicate the frozen analysis before generalizing.

## Recommendation across all nine phases

Retain minimax regret and equal-decision linear Accuracy as research benchmarks. Prioritize joint certificates and bounds, then test whether calibrated nested risks improve on consecutive evidence. Keep difficulty external to baseline scoring. Study the midpoint adjustment only after validating human risk. A stable search, a deeper search and an observed win are each insufficient to validate either score.

Independent Opus review highlighted selective resolution and potential circularity. The review interpreted miss probability as the opponent's failure to punish. Phase 7 explicitly uses the reference mover instead. Chess tablebases and independent binomial trials suggested in review do not transfer to this archive. The remaining objections motivate out-of-sample difficulty and joint sensitivity bounds.

**Untested claims.** Rule and binary parity, reference yield, incremental value of search histories, transfer across devices and presets, calibration on unresolved positions, human identification and population support, added value of ordered history, player-level dilution, acceptable credit and stability of rankings all remain open. No production access, model fitting, engine run or implementation formed part of this study.
