# P5 comparison protocol v1 · 2026-12-14

Frozen before independent sampling for [#645](../../docs/todo/F645-rapfi-website.md).
This defines research comparisons only. No sampling, product formula, label threshold or release
is authorized by this document. Record amendments before looking at any new test data.

## Which comparison answers which question?

1. The [owner's practical target](accuracy-check.md#approved-baseline) is estimated winrate
   loss. The primary descriptive comparison is **unsplit consecutive Fast Nodes against
   deeper consecutive estimates** on the same decisions. Report agreement in percentage
   points. There is no validated threshold for acceptable agreement.
2. Run the requested **50/50 split** as a secondary paired experiment. It changes the search
   schedule and can cover a final playable endpoint. Compare its error with consecutive on
   their common decisions and its coverage on the entire frame. It cannot replace a failed
   primary comparison or authorize split presets in replay.
3. The [locked confirmatory comparison](accuracy-validation.md#locked-design) remains
   calibrated targeted versus calibrated consecutive, each unsplit at 5M. Defer it until
   both predictors exist, fit the budget and have frozen development calibration. Neither
   raw split nor deeper Rapfi is a targeted predictor or a minimax certificate. Keep the
   historical minimax analysis separate from practical agreement.

## Admission before evaluation

Require documented local use permission, sampling frame, inclusion probabilities, dates,
rules, outcomes, player linkage and development overlap checks. Reserve disjoint future
test and later replication periods. Never sample live games. Use whole public completed
games. Retain returning players. Record screened counts and exclusions by reason.
Replay every ordered prefix and ending in GameEngine before search. Reject ambiguous rule,
unknown opening, illegal moves, inconsistent winner, post-terminal moves and incomplete
histories. Start with explicit 15×15 ordinary alternating Freestyle, no walls, portals,
torus or swaps. Report Standard separately. Other sizes and openings need a separate
parity check. These restrictions affect research claims only.

Count each legal placement with at least two choices, including the opening, forced defenses
and proven losing roots. Keep single-choice transitions for continuity only. Never count
resignation, timeout or agreement as placements. Keep missing estimates in the denominator.
Report familiar and novel states separately using rule-aware symmetry and ordered history.
Use inverse game inclusion probabilities per decision. Keep games sharing players or relevant
positions in one block. Inspect component sizes before inference. If common openings join
most games, limit results to descriptions and bounds.

## Search and accounting

Pin build 3dc459855afc, its model and profile, strength 100, style 0 and one PV. Record
device, browser, threads, ordered moves, side, options, method order, timing, last PV and
final counters. Primary setting is single with one thread and a Worker reused within a game
and method. Report multi with two threads separately. Randomize method order per game,
isolate Workers across methods and games, repeat twice more for variability and run a
fresh-Worker-per-search sensitivity. Keep the first run primary even on failure.

| Method | Calls for N placements | Nodes requested per call |
|---|---|---|
| Consecutive | N pre-move roots, reuse the next estimate | 5M |
| Split control | Two per placement except a terminal successor, repeat interior roots | 2.5M |
| Deeper reference | N roots plus a playable final successor, isolated from both methods | 20M |

Use exact board endpoints from legal replay (Black win 1, White win 0, draw ½).
Leave unused split allowance unspent. If play ends externally on a playable board,
consecutive abstains on the last placement. Split can use its second half. Charge the
extra deeper search to research only. Never borrow it for either method or infer board
value from the recorded result. A new player-facing endpoint budget needs owner approval.

Keep 10M and 50M, and 5/30/60 seconds, as separate unsplit secondary settings.
Compare each to four times its cap in the same unit outside the player budget. Verify
that the harness supports each request before running it. Never pool modes or transfer
unused work. Preserve both requested and actual totals, including overshoot.

- Use the last numeric PV in [0,1] with valid matching final counters. Nodes require a
  node stop at or above the request for full consumption. Time requires a time or managed
  stop at or above the request. Count shorter time or managed stops only in Time cap results.
- Include numeric mate, singular and trivial stops in cap results only. A stop reason
  alone proves nothing. Exact rule endpoints require no search. For full consumption
  require every searched endpoint of every method in that comparison to reach its limit.
- Missing PV or counters, unknown stops, inconsistent counts, external stops, cancellation,
  deadline and node watchdog give no estimate. Report each reason. A missing shared root
  affects both adjacent changes. Keep interrupted games and unattempted decisions visible.
  Never impute 50%, carry forward an estimate or select the best retry.

## Analysis and gates

For Black use 100 × (Black before − Black after), for White reverse the sign. Keep negatives.
For each method report coverage, signed error and absolute error against deeper on its
own available pairs. Repeat on the three-way intersection and full-consumption subsets.
Compare split minus consecutive absolute error within decision. Break down by build, rule,
budget, Worker reuse, stop, color and ending. Repeat without independently proven losing
roots. Report unresolved counts and [0,100] true loss bounds absent stronger evidence.
For missing signed estimates use [−100,100] pp, hence [0,200] for missing absolute errors.
Bound the paired difference using the same deeper value for both. A deeper evaluation
can share model errors. Agreement cannot establish correctness.

Verify both endpoints and signed change against independent tactical proofs. Any rule
mismatch or certificate contradiction blocks the affected scope. Report tactical fixtures
separately. For confirmatory work retain the [paired bounds](accuracy-validation.md#paired-decision-rule)
and stratified independent-block resampling. Freeze the research gates at upper 95% interval
endpoint below −0.005 for worst-case squared-error contrast on both full and common frames,
upper endpoints below +0.02 for both false and missed severe-call increases at q ≥ 0.5,
and lower coverage difference above −0.02. Require nonempty reference classes under all
feasible assignments. Use Holm at 0.05 for secondary superiority tests. No interim selection.
These gates apply only to calibrated minimax research.

Before enrollment require a documented sampling and review plan, frozen candidate artifacts,
development estimates and [joint power simulation](accuracy-validation.md#power-and-stopping)
with calibrated type I error and ≥80% joint power. Otherwise defer inference. Replicate
before generalizing. Owner review after validation must settle the estimator, attribution,
missing evidence, final actions, mapping, aggregation and labels. Difficulty credit also
requires verified human data, a defined population and separate validation.

## Development extension for 19x19

The owner authorized a separate 19×19 study on December 14 after the
[backup audit](accuracy-dataset.md#december-13-backup). Keep the 15×15 primary
comparison frozen. Treat both 19×19 Freestyle layouts as separate development
groups. No pooling across layouts, sizes or builds. The two snapshots are
already observed and cannot enter a future independent sample.

For this feasibility run, include all 24 plain and 87 wall games. Verify recorded
colors, endings, edge coordinates, overlines, walls, opening adjacency and the
minimum distance for Black's third ply. Skip the empty wall root for every method.
Keep the opening in the placement denominator. Check the returned move for
legality at each queried position. Analyze changes by color with no attribution
to individual players. Recorded colors cannot establish ordinary opening ownership.

Use a single randomized order of the three methods per game and build, with separate
Workers reused within methods. Use 10k consecutive, 5k per split endpoint and 40k
deeper nodes for the development run. Apply the existing endpoint and missingness
rules. Report placement counts, coverage, common and full-budget errors and
full-frame bounds. No sampling inference, product scores or Fast Nodes claim.
Future prospective work on 19×19 requires new dates, verified opening metadata,
independent blocks and the usual enrollment gates.
