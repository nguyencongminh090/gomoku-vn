# Accuracy Check and fair play

**Research priority · 2026-12-17.** [Complexity, human Accuracy and engine agreement](accuracy-complexity.md) sets out the four owner questions, the hard-position hypothesis and the mathematical and empirical tests.

## Owner clarification · 2026-12-17

Accuracy Check aims to identify abnormal player behavior, determine which metrics measure similarity to an engine, and ultimately detect cheating through engine assistance. Earlier wording excluding cheat detection misrepresented the purpose. This clarification concerns the goal. The metrics below are research candidates. No detector, threshold or enforcement policy has been selected.

[Current v2 scoring](../../client-v2/src/accuracy-score.ts) measures estimated winrate preserved. [Requests](accuracy-requests.md) remain advisory. A high score or a single game cannot establish assistance. The existing [report review workflow](../../docs/todo/B208-cheat-reports.md) is unchanged.

## What the current evidence shows

- Linear accuracy averages 100 minus positive winrate loss in percentage points. One 100 pp loss and 29 zero losses yield 96.67%. Saturation and forced sequences can produce many full scores.
- In the reviewed 60-ply example, 93.8% and 94.8% describe move quality. Exact matches were 16/20 and 21/24. Sixteen plies lacked comparable same-depth PV evidence. The two metrics use different samples. Neither establishes how often comparable humans would match.
- [Exponential and piecewise mappings](accuracy-math.md#5-from-loss-to-the-two-scores) change penalties. They provide no human comparison by themselves. The [500k pilot](p5-verification.md#500k-extrapolation-pilot) measured search disagreement. It did not validate a detector.

## Candidate comparisons

1. Report exact Top 1 matches and inclusive equal-best matches separately. Count the latter once when the played move is first or ties first on raw score at the same depth. Report comparable, eligible and missing counts by player. Track moves outside the returned MultiPV set separately and test for selection bias.
2. Start with expected move matching. Let Mᵢ indicate a match and pᵢ be its predicted frequency among verified unaided players in comparable positions. Compare observed O = ΣMᵢ with expected E = Σpᵢ. Estimate pᵢ using pregame strength, rule, opening familiarity, phase, time available, plausible alternatives and tactical difficulty. Separate obvious forced replies from hard-to-find unique defenses.
3. For independent decisions with known probabilities, Z = (O − E) / √Σ[pᵢ(1 − pᵢ)] when variance is positive. Use this as an illustration only. Estimate variability across intact games and players, account for fitted probabilities and repeated screening. Z is not a probability of cheating.
4. Compare observed loss to expected human loss in the same context. Investigate raw and scaled engine gaps alongside matching. Keep [difficulty-adjusted player feedback](accuracy-scores.md#8-difficulty-adjusted-accuracy) separate from estimating human expectations.
5. Later compare likelihoods of the observed choices under unaided and assisted play, including intermittent assistance, if independently labeled data support both models.

The [FIDE screening overview](https://fpl.fide.com/how-screening-works/) provides a chess precedent for matched human comparisons. These proposals require Gomoku-specific validation.

## Open research questions

- Can we collect verified unaided play, controlled assisted sessions and reliable decision clocks? [Phase 9.4](accuracy-experiments.md#94-are-human-risk-labels-and-context-sufficient) found zero eligible decisions for its human-risk study.
- How stable are results across engines, versions, node budgets, MultiPV coverage, openings and rules? Record search settings and missingness. Compare full-game and informative-position results using criteria defined before seeing the player's choice.
- On held-out players and later games, what are calibration, false-positive rates, sensitivity and precision at realistic prevalence? Report uncertainty by rating, rule and time control. Examine repeated account checks and small samples before selecting any review threshold.
- Which positions explain a repeated deviation, and could preparation, rating uncertainty or search noise explain it? Preserve replay evidence and uncertainty for human review.
