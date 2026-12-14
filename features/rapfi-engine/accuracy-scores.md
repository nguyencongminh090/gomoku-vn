# Phases 4–8 · From partial evidence to two player scores

Research proposals only. All numerical examples are hypothetical. The [two reporting roles](accuracy-check.md#two-scores-per-player) are approved. No estimator or credit policy is approved.

## 4. Reference design

Fix rule, layout, legal history, ownership and terminal convention first. Begin with the [209 candidate games](accuracy-dataset.md) separately by rule. Reconstruct eligibility before using any result. A win certificate for the mover needs one sufficient strategy covering all legal opposing replies. A loss requires covering all mover options with refutations. A draw requires both bounds. Validate independently of engine ordering, including overlines, counter-wins and ending conditions. Withhold disputed states. Reviewers see the board and required action but are blind to scores, player, method and recorded ending. Independently check certificates and retain disagreements as unresolved.

Use the [action bounds](accuracy-math.md#how-much-can-evidence-establish) to form feasible sets. To prove at least half loss, a losing played move and one drawing or better witness suffice. To exclude full loss it suffices to prove that the played move draws or better, or that the root cannot win. Thus a draw guarantee for the played action can settle one event even when all rivals remain unknown. Seek a witness on either side before ordering runners-up. Deeper search, repeat agreement and expert votes can guide verification but remain secondary comparisons.

Draw games with known probabilities and sample decisions within games using recorded conditional probabilities. Maintain a random base sample in every supported stratum. Enrich rare tactical or disputed cases separately. Following [Horvitz and Thompson](https://doi.org/10.1080/01621459.1952.10483446), for a population mean over decisions with known frame size N, sum sampled contributions divided by their total inclusion probabilities and divide by N. If N is estimated, use the corresponding ratio and account for denominator uncertainty. For a base inclusion probability .1 and independent supplemental probability .5, inclusion is .55, not .6. Weighting corrects sampling, never a failure to resolve a sampled case.

Compare uniform effort, witness-first verification and deeper matched searches at equal **research** cost. For independent draws within strata h with population shares W_h, pilot standard deviations σ_h of a chosen paired bound and average costs c_h, minimize Σ W_h²σ_h²/n_h subject to Σ c_h n_h = C. Differentiation gives n_h proportional to W_h σ_h/√c_h. With equal shares, twice the variability and four times the cost imply equal counts. Apply to independent primary units, impose minimum representation and adjust for clustering. If partial identification dominates sampling error, compare expected reduction in weighted bound width per unit cost instead. Freeze allocation from development. Report width, settlement of each event, cost and subgroup coverage. An easy-only audit can settle more cases and leave the decisive contrast unknown.

## 5. Probabilistic Move Accuracy

Let E contain only reproducible search and rule evidence, including missingness. Fix a decision population and model across players. For nested risks p=P(R≥½ | E), q=P(R=1 | E), the masses on zero, half and full loss are (1−p,p−q,q). Require 0≤q≤p≤1. Estimate the three masses jointly or factor q=p times the conditional full-loss fraction among losses. That fraction is undefined when p=0, where q is already zero.

$$
m=(p+q)/2,\qquad A=100(1-m).
$$

Averaging the two binary Brier losses gives a score whose conditional excess risk is half the sum of the two squared probability errors, by expanding each square. This identifies both risks. Squared regret error alone cannot distinguish (.4,0) from (.2,.2). Both give A=80, but the second has a one-in-five full reversal risk. Keep both diagnostics. A 20 percentage point sigmoid drop alone implies neither distribution. A certified longer win has A=100 even if a mate distance changes. Preserve signed unknown distances.

Use proof when decisive, otherwise compare a simple calibrated consecutive predictor with same-root and targeted alternatives. Preserve signed changes, categorical mate signals and completeness. Do not assign zero loss to a missing action. On exact representative labels compare empirical cell frequencies with partial pooling. On partial labels carry the [event bounds](accuracy-search.md#35-loss-probabilities). A cell mean in [.25,.40] implies expected Accuracy in [60,75] for that cell. An individual unresolved decision can still have any feasible discrete score. The midpoint minimizes worst-case squared distance to the unknown cell mean by equalizing endpoint errors. It is not a calibrated probability. Recommend withholding unsupported point estimates.

## 6. Per-player game Accuracy

Use each player's legal decisions in one game, with ownership evaluated at that turn. For a fixed set I of n decisions use

$$
A_g=100\left(1-\frac{1}{n}\sum_{i\in I}m_i\right).
$$

This is the expected complete mean if each m_i conditions on the same game evidence or if other evidence adds no conditional information for that move. With separate local summaries it is a mean of local predictions. Test game calibration separately. Variance of the latent average loss is (Σ variances + 2Σ pairwise covariances)/n² under a common conditioning set. Two perfectly correlated losses with variance .25 each give variance .25 for their mean, double the independence calculation. Adjacent comparisons can reuse a root. Keep games intact.

Keep equal decision weights and report proven full reversals plus expected count Σq_i when justified. That sum is not the chance of any reversal. Under common conditioning that chance lies between max q_i and min(1,Σq_i). Nine perfect moves and one full loss give 90. A harmonic mean gives zero. Weighting the loss twice gives 81.82. Neither alternative preserves a fixed per-decision deduction. Avoid averaging both players together.

**Revision to phase 1.** Exclude structurally forced actions. For the primary research comparison keep all multi-action roots including proven all-losing ones. Dropping only *proven* losses makes the denominator depend on proof budget. One full mistake followed by nine truly lost decisions gives 90 when all are retained and 0 if all nine are recognized and removed. Neither convention measures conversion speed. Always show dilution sensitivity with proven all-losing roots removed and separately with all known equal-outcome choices removed. A later saving chance counts afresh. If the eventual target excludes all truly lost roots, bound that different estimand over feasible eligibility assignments. Do not infer eligibility from the after-value.

Keep missing evidence in the denominator. Sum feasible score endpoints and divide by n, giving unknown cases [0,100]. With two perfect decisions, one half loss and one missing comparison the range is [62.5,87.5]. These are outer bounds if decisions constrain each other. A non-board ending does not supply a terminal value. No eligible decisions means unavailable. Report assessed counts separately. For validation, sample whole games for this endpoint, since sparse move audits leave wide game bounds.

## 7. Human difficulty

Define H as information available before commitment. Fix a reference period of public completed games with verified human participation, rule, layout, pregame strength band and clock context. Sample a decision from this population. Within a band, use decision frequencies and compare equal-player weighting as sensitivity. For cross-player comparisons standardize to the same frozen mixture of bands with common support. Do not let the focal player's identity determine credit. Unknown strata remain separate.

$$
d(H)=\sum_a P_{ref}(a\mid H)\,1\{R(s,a)\ge 1/2\}
$$

Here H includes the state s. For compressed features average over compatible states too. This is the reference mover's risk of losing an outcome level. It is unrelated by definition to the opponent's chance of exploiting an error. Actual sampled choices with adjudicated loss events suffice for grouped risks. A single choice does not reveal the exact state-specific propensity. If every action preserves the outcome, d=0 even on a forced loss. Distinguish this case from a genuinely easy saving choice.

Five equal wins and five equal losses share maximal top-five entropy. With the same five good options and a bad tail, reference mass .99 versus .30 on the five gives d=.01 versus .70. A sole saving block can attract .99 of choices when obvious and .10 when hidden at the same engine gap. Legal threats require checking overlapping defenses and counter-wins. A sequence of forcing moves can make a visually dense board easy.

Start with rule, phase, value, clock and strength. Add gaps and acceptable counts, then entropy with tail coverage, legal threat features and recent ordered history. Compare against shuffled history with board fixed and a simple unordered summary. Match visible and hidden defenses using blinded assessments. Use independent loss labels, exclude action and future information from predictors, and cross-fit by held-out groups. Compare Brier error and calibration on later games and new players separately. A model predicting the human move well can fail to predict meaningful loss when alternatives tie. [Anderson et al.](https://arxiv.org/abs/1606.04956) motivate solved benchmarks and [McIlroy-Young et al.](https://arxiv.org/abs/2006.01855) motivate human choice prediction. Neither establishes transfer here.

## 8. Difficulty-adjusted Accuracy

Compare three conventions. An additive performance residual relative to expected reference loss rewards success on hard boards but can leave the 0–100 scale and needs severity beyond d. A normalized weighted mean with weights 1−d cancels adjustment in a one-decision game and can become undefined. Directly discounting all loss by 1−d gives almost perfect scores to catastrophic errors on sufficiently difficult boards.

For a conservative first comparison preserve both endpoints and grant relief only for half loss. Let λ lie in [0,1]. Give a known half loss 50+50λd points. Taking expectation gives

$$
A^+ = A + 50λd(p-q).
$$

Use the same denominator as phase 6. This is a policy applied to the baseline distribution with d frozen. It does not condition baseline risks on human difficulty. If probabilities and difficulty are jointly uncertain, propagate feasible combinations or joint draws. Multiplying posterior means omits covariance. For fixed d the adjusted loss coefficients on p and q are (1−λd)/2 and (1+λd)/2, both nonnegative. Hence ordered risks preserve score order at fixed difficulty. Require λ<1 for strict separation even at d=1.

At illustrative λ=.5, a known half loss scores 52.5 at d=.1 and 72.5 at d=.9. A full reversal always scores zero. The two A=80 examples in phase 5 score 89 and 80 at d=.9. Thus severity matters beyond the mean. A half loss at d=.9 can outrank a .4 expected loss at d=0 (72.5 versus 60). This is a deliberate possible ranking reversal. If equal expected losses must always receive equal relief at equal d, this candidate fails. A linear expected score retaining both endpoints and depending only on the mean cannot give nonzero relief.

**Recommendation for study.** Compare this bounded midpoint policy with λ=0 and the full discount control. Retain the baseline prominently. Freeze the reference population and use out-of-sample d. If d is unknown, bound it by [0,1] and report the resulting range. Do not silently substitute zero. A predictive study cannot establish deserved credit. Preserving catastrophic penalties, tolerable reversals and the value of λ remain product judgments. Test these separately in [phase 9](accuracy-validation.md).
