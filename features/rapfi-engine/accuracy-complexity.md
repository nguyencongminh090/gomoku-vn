# Does position complexity affect human Accuracy?

[Next session · Theory, Top 2 pilot and experiment plan](accuracy-research-handoff.md)

**Owner research questions · 2026-12-17.** This is the central research program for [Accuracy Check and fair play](accuracy-fair-play.md). The earlier [engine profiles and Pattern Position Decoder](accuracy-check.md#a--descriptive-statistics-and-falsifiable-controls) supply candidate measurements. Mathematical justification and empirical validation have equal priority. The definitions below are proposals. No effect size or screening threshold has been established.

1. Does complexity affect Accuracy? Estimate how human scores, losses and engine agreement vary with complexity. Test both directions and nonlinear effects.
2. What constitutes strategic complexity and tactical complexity? Can they vary independently?
3. What statistical information does the distribution of engine evaluations across moves add to the definition of complexity?
4. Can board patterns and their interactions measure complexity beyond engine evaluations?

**Central hypothesis.** Repeatedly finding Rapfi's preferred move or preserving equivalent winrate on positions difficult for comparable unaided humans may provide stronger evidence of assistance than equally frequent agreement on easy positions. Test exact choice and equivalent value separately. A rare human success alone cannot establish the hypothesis.

## Define complexity before observing the move

Use a vector C = (tactical, strategic, engine profile, patterns) before attempting a scalar index. Keep the board descriptors separate from human difficulty conditional on strength, time remaining, rule, opening familiarity and phase. Also measure engine instability independently. Inferring complexity from a player's error and then using that error to demonstrate an effect would be circular.

| Component | Candidate measurements from the position | Discriminating comparison |
|---|---|---|
| Tactical | Independent immediate threats, legal saving replies including counter-wins, forcing depth, branching of viable defenses at a fixed horizon | Obvious block versus hidden unique defense with the same best-to-second gap |
| Strategic | Distinct viable plans grouped by region and future threat sets, trade-offs between initiative and defense, flexibility after plausible replies | Quiet positions with similar immediate tactics but different numbers of distinct plans. Define plan grouping in advance and check agreement between blinded annotators |
| Engine profile | Best value, gaps, near-best count, entropy and effective count at fixed K and temperature | Similar gaps with different tails. Repeat at K = 5 and 10 and record coverage |
| Patterns | Open and broken threes, fours, intersections, shared defenses, attack-defense overlap and connected threat groups | Same raw counts with shared versus independent defenses. Compare counts alone with interaction features |

Allow mixed strategic and tactical positions. Validate patterns under the actual rule, walls, board topology and forbidden moves. Count legal effects and retain dependencies. Two threats stopped by one square differ from a fork. Never use the played move or subsequent game history to construct C.

## Outcomes and mathematical checks

For a fixed pre-move position let v(a) be a comparable mover value in percentage points and v* the best available reference value. Define M = 1 for a designated first move, E = 1 for an exact top-value tie including first, and W = 1 when v* − v(a) ≤ ε. Fix the tie-break and ε ≥ 0 before testing. Compare on the same search scale. Estimate ε from independent search variability and report sensitivity. Keep proven outcomes separate from finite engine estimates.

- **Nested events.** On complete common evidence M ≤ E ≤ W because first has zero gap and every exact tie is within ε. Thus P(W) = P(M) + P(W and not M). Report both terms. Adding M and W as independent hits counts a first choice twice. Unknown played values require separate coverage or a matched search.
- **Accuracy.** For v2 consecutive loss L in pp, A = 100 − L. By linearity, E[A | C,X] = 100 − E[L | C,X]. A difference of means therefore reverses sign exactly. Same-root W tests a different question. Higher Top 1 agreement need not raise A when actions tie. Use independent stronger evaluations to check for shared search noise in predictors and outcomes.
- **Human difficulty.** For independently assessed loss R and fixed meaningful threshold δ, estimate P(R > δ | C,X, unaided) on separate players. Difficulty depends on the event. With five equally good moves and uniform human choice among them, P(M) = 1/5 while P(W) = 1. Low exact agreement can coexist with perfect value preservation.

### What the engine distribution identifies

For comparable top-K values define gaps gⱼ = v* − vⱼ and qⱼ = exp(−βgⱼ)/Z with Z the sum of these weights and β = 1/T > 0 in inverse pp. These are normalized profile weights. Engine winrates describe different conditional outcomes and need not sum to one. Human choice frequencies require independent observations.

For fixed K ≥ 2, entropy H = −Σ qⱼ ln qⱼ = ln Z + β E_q[g]. Differentiating the finite sum gives d ln Z/dβ = −E_q[g] and d E_q[g]/dβ = −Var_q(g). Hence

    dH/dβ = −β Var_q(g) ≤ 0.

The same board can appear more uniform solely by increasing T. Adding a constant to all values preserves every gap, so five equal wins and five equal losses both give H/ln K = 1. Entropy alone cannot identify position value or human difficulty. Report T, K, best value, missing tail and effective count exp(H). Compare against the simpler second gap and near-best count.

### When does a hard-position hit carry more evidence?

Take one prespecified event Y, either M or W. Conditional on the same context, let p = P(Y=1 | unaided) and q = P(Y=1 | assisted), both strictly between zero and one. The Bernoulli log likelihood ratio is

    ℓ(Y) = Y ln(q/p) + (1−Y) ln((1−q)/(1−p)).

This follows by dividing the two Bernoulli probability masses and taking logs. A hit favors assistance exactly when q > p. A hard hit is stronger than an easy hit exactly when q_hard/p_hard > q_easy/p_easy. Lower p alone is insufficient. For example, hypothetical easy rates (p,q) = (.80,.96) give a ratio of 1.2. Hard rates (.10,.60) give 6, but (.10,.11) give only 1.1. Estimate both rates separately for each event. Without assisted labels report deviation from a human baseline only.

Include misses. For dependent decisions, factor the joint likelihood by the chain rule using probabilities conditional on earlier history. Summing marginal log ratios assumes independence. For a combined model use mutually exclusive first, other equivalent and outside-band outcomes. Treat missing evidence separately.

## Comparison and validation plan

1. Establish verified unaided cohorts and controlled assisted samples. [Phase 9.4](accuracy-experiments.md#94-are-human-risk-labels-and-context-sufficient) lacked eligible human-risk observations. Separate games, players, repeated openings and symmetric positions across training and evaluation. Reserve later games for a time check.
2. Start with context and best value. Compare tactical only, strategic only, engine gaps, entropy, pattern counts, pattern interactions and combined models against that baseline. Remove each feature group in turn. Compare held-out loss error and probability calibration, Brier score and log loss for M and W. Report uncertainty clustered by player and game. Observational differences establish association. A causal claim needs a design such as randomized assignment of matched position variants with explicit controls for what changed.
3. Compare v2 mean, alternative score mappings, raw match rates, conditional expected matching, loss residuals and likelihood ratios at the same coverage and false-positive rate. Test whether complexity adds information on unseen players. Evaluate exact and value-equivalent hits separately, including intermittent assistance. Report uncertainty, subgroup errors and effects of repeated screening.
4. Reject the stronger-signal hypothesis for settings where hard hits have no larger likelihood ratio. Report inconclusive estimates when evidence is sparse. For each future formula document the target, assumptions, derivation, units, bounds, limiting cases, counterexamples and an independent test that could falsify its practical interpretation.
