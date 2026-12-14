# Accuracy Check development experiments

14 December 2026 local time. No product settings selected. See the [prospective protocol](accuracy-validation.md). Local design and scripts live in ~/accuracy-p9 outside version control. Each stage below tests the question recorded in design.md before measurement.

## 9.1 Can immediate and fork certificates settle half of both events?

The supplied compressed snapshot passed in-memory quick_check after changing only bytes 18 and 19 of the decompressed copy to 1. SHA-256 pinned locally in archive.sha. Join the explicit two rules with positive counts and both flags zero. All 209 had empty layout arrays. The project decoder and GameEngine with surrogate seats and inert logging/rating dependencies accepted every move, alternating color, length and ending. All 168 board wins matched winner_color. Leave the board value open after 20 resignations, 19 timeouts and two agreements. These endings are consistent with play but their external cause cannot be verified.

Swap2 is unrecorded. Drop up to five opening placements per game because either player can place multiple colors then. Analyze only ordinary continuations under final color ownership. Five short Freestyle games disappear. Results are conditional on that reconstruction, with no claim about original actor identity or public access. Wall-only restrictions do not apply. No evidence here supports other variants.

Sample 20 intact suffixes per rule after ordering by start and game key and independently shuffling each with Python seed 914. Also enumerate the frame. At each root check all five-cell windows, excluding same-color extensions for Standard. Certify wins immediately or via two distinct next winning squares with no immediate counter-win. Two opponent wins with no counter-win certify loss. A single missed block alone leaves regret unknown. For mover values in half units keep edges (a,b) to the next mover with regret (a+b−2)/2 ≥ 0. Filter both ways and optimize each player's total over paths.

| Rule | Games / placements | Suffix decisions | Sample settled / total | Local settled | Path zero / half / full / unresolved | CPU seconds |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle | 146 / 3727 | 3010 | 40 / 525 | 300 | 301 / 0 / 2 / 2707 | 2.70 |
| Standard | 63 / 2204 | 1889 | 32 / 545 | 91 | 91 / 0 / 0 / 1798 | 1.30 |

Both events have identical settlement here. Remaining sets contain all three regrets. Mean per-seat Accuracy interval width in percentage points fell from 86.84 to 86.68 and stayed at 94.14 respectively (282 and 126 seats). Immediate threats by either side enrich settlement to 211/611 and 70/272 within the census. Among penultimate moves before wins, zero / full / unresolved counts are 85 / 1 / 34 and 21 / 0 / 27. Synthetic immediate, overline, counter-win, double threat, single unresolved defense, fork, last-cell and path checks passed. Half settlement fails by a wide margin.

### Follow-up after the low yield

Could three additional forcing checks double settlement? Recursively try a move creating a four, reject immediate counter-wins, follow the mandatory block and end with a win or double threat. Every other reply allows a win next turn. Independently replay 351 Freestyle and 135 Standard winning witnesses with GameEngine._checkWin, enumerating counter-wins at each check. This checks lines independently of the Python window code. Both implementations assume ordinary play. Absence of a witness proves nothing.

| Rule | CPU s including shallow pass | Local / path settled | Sample settled | Path zero / half / full | Unresolved | Mean joint seat width |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle | 84.76 | 313 / 315 | 42 / 525 | 301 / 0 / 14 | 2695 (89.53%) | 86.33 pp |
| Standard | 25.45 | 91 / 91 | 32 / 545 | 91 / 0 / 0 | 1798 (95.18%) | 94.10 pp |

Neither rule doubled. The useful gain was in full losses, from two to 14 in 11 Freestyle games. Path propagation added only two settled decisions beyond the extended local bounds. No exact player total among 408 seats. These open-board witnesses cannot establish draws, so equal settlement of the two thresholds is a limitation of the evidence. A single successful block remains unresolved unless further evidence constrains its value.

## 9.2 Do cold searches repeat?

Use a private copy of build-caro-rel/pbrain-rapfi. ABOUT reported Rapfi 0.43.02, clang++ 21.1.8, AVX512 VNNI on i7-1165G7. Networks/config.toml supplied a classical model only. Append a mix9svq evaluator using the two distribution networks. Pin binary, original config, model, both weights and modified config locally. Require actual weight-load messages. This tests the native artifact only. No source revision or P4 WASM parity established.

Cold process per root, YXBOARD in recorded order with side to move as SELF, YXNBEST 1 or 2, INFO RULE 0/1, THREAD_NUM 1, STRENGTH 100, STYLE 0, SHOW_DETAIL 2, MAX_NODE as below. Default 32 MiB TT, database disabled, no time command. Up to four jobs concurrent. 50,000-node timing controls took 113–176 ms of reported search with compatible networks. Black and White forced win and loss controls returned +M1 and −M2 respectively under both rules. Four overline controls distinguished the rules. Standard 19 disabled NNUE and used classical evaluation. Exclude those 18 games (691 suffix decisions) from network claims. Standard 15 and all four Freestyle sizes loaded weights.

Use the first two shuffled games per rule, index 8 zero-based and next root, repeat the first root per rule. Run same-root top two separately. Shuffle these jobs with seed 915. After smoke and initial runs add a separate restricted challenger batch as below. A missing Python logging import interrupted scheduling after six saved traces. Resume only missing jobs. Timing is descriptive. Every main and enriched search requested the entire 5,000,000-node Fast Nodes allowance. Never top up early stops.

| Rule | Jobs including repeats and restricted | Near cap / early mate output | Approx. million nodes | Sum of reported search s | Top switches / PV string changes |
|---|---:|---:|---:|---:|---:|
| Freestyle | 9 | 5 / 4 | 26.325 | 162.4 | 27 / 115 |
| Standard | 9 | 8 / 1 | 41.839 | 189.9 | 6 / 145 |

All 18 returned moves. Near-cap summaries showed 5000K or 5001K nodes. Early summaries ranged from 95K to 1837K. The protocol rounds final work and time. Exact counters at PV updates are retained locally. Mate or singular stopping is possible after 24 additional iterations. The precise internal trigger is unavailable. Compare only latest depths with all requested ranks present. A partial next iteration can change the final summary. PV changes include length changes. Both cold repeats matched top move, score and entire latest complete PV. Two pairs cannot establish accuracy or reliability across devices.

## 9.3 Can same-root cover half and improve paired squared error?

Consecutive proxy uses signed u(before) + u(after) − 1 for mover-view engine WINRATE, then floors at zero. Keep mate sign and distance in traces. Same-root subtracts played utility from the better returned value. The exploratory restricted method uses YXBLOCK to leave the played move and one rival. Rank other cells by sum of 10^k over unmixed length-five windows containing that cell with k occupied cells, ties by coordinate. This costs no additional search. It can omit every winning rival. Require two distinct ranked moves at a common depth for both pair methods. A missing rank abstains even when a tactical shortcut returns a move. None is calibrated. No unrestricted targeted estimator was available.

All four ordinary decisions remained fully unresolved. No negative signed change occurred, so this sample cannot assess flooring bias. The following is an equal-case diagnostic across the two rules, with two cases per rule. Entries are candidate minus consecutive. Optimize over the same regret on both sides. For missing scores allow the full feasible squared loss range. For the two event diagnostics use hard predictions from proxy ≥ ½ and ≥ 1. These are binary Brier contrasts with no probability calibration.

| Method | Coverage F / S | Common squared contrast | All four squared contrast | Half event, all | Full event, all |
|---|---|---|---|---|---|
| Top two | 1/2 and 1/2 | [−.00785, .00607] | [−.37012, .49263] | [−.5, .5] | [−.5, .5] |
| Restricted | 2/2 and 2/2 | [−.23005, .40120] | same | [−.25, .25] | [0, 0] |

Top two just met coverage. Neither comparison establishes improvement. No assessed ordinary proxy called full loss. With uncertain class membership a conditional miss rate could have an empty denominator. There is only one scored decision per sampled game, so paths cannot further tighten these paired bounds. The full suffix player intervals above remain the defensible aggregation. A point estimate of per-player prediction error is unavailable.

### Separate tactical stress test

First qualifying played fork per supported rule and first certified Freestyle full loss, then all remaining 13 certified full losses. Reuse the first loss. No Standard full loss was certified. These 64 extra jobs bring the total to 82. The 56 full-loss jobs reported roughly 0.954M nodes combined and 2.39 s of search, including zero-node immediate returns. Both played forks gave consecutive zero and both pair methods abstained. No false severe call on those two controls. Calling a full loss severe, count abstention as a miss.

| Freestyle full losses | Assessed | Severe calls | Wrong assessed zeros | Misses including abstention |
|---|---:|---:|---:|---:|
| Consecutive | 14 | 14 | 0 | 0 |
| Top two | 0 | 0 | 0 | 14 |
| Restricted | 6 | 2 | 4 | 12 |

On the six assessed restricted pairs the squared penalty increase was 2/3. Across all 14 it lies in [4/14,12/14] for regret and both events. Top two spans [0,1]. The restricted heuristic fails even on assessed decisions because two losing moves can tie. Preserve an unrestricted search for alternatives in further designs. The tactical sample favors short forced lines by construction. It supplies no population ranking or evidence about half losses.

## 9.4 Are human risk labels and context sufficient?

Require explicit human status for both seats, clock context and independent regret evidence. The games and moves snapshot supplies neither verified human status nor a decision clock. Timestamps cannot recover pauses and increments. Zero eligible decisions. As a shortfall diagnostic only, restrict to distinct known accounts, sort by start and hold out the last fifth rounded up. Drop earlier games ending at or after the cutoff. Match board size, rule, colors, side and all eight square symmetries under ordinary continuation.

| Rule | Games / decisions / IDs | Earlier / later games | Returning / later IDs | Later decisions / seen earlier / unique novel | Certified full losses across both periods |
|---|---|---|---|---|---:|
| Freestyle | 53 / 1379 / 15 | 42 / 11 | 3 / 6 | 365 / 0 / 365 | 1 |
| Standard | 63 / 1889 / 8 | 50 / 13 | 2 / 3 | 324 / 14 / 299 | 0 |

Even treating accounts as humans would retain only one certified full loss. Withhold human fitting, threat/history comparisons and adjusted credit. Later work should compare a rule, stage and clock baseline to added threat and ordered history features on intact later games with verified human metadata, tracking repeated positions and account overlap. Keep this independent of objective calibration.

## 9.5 Can the observed yield support an independent trial?

No. Freeze this development decision before any independent access. Keep the entire snapshot in development. Never promote its later fifth to an independent test. Reserve the first separately authorized future period and a subsequent nonoverlapping replication period. No such sample was provided or opened.

- Primary scope is ordinary public completed Freestyle, no walls or portals, verified post-opening ownership from placement six. Sample whole games uniformly, weight decisions equally, retain returning players, report symmetry overlap separately. Keep shared players, games and positions together for uncertainty. Stop at descriptive bounds if blocks collapse.
- Freeze the [phase 9 gates](accuracy-validation.md#paired-decision-rule) for research planning. Compare calibrated unrestricted targeted versus calibrated consecutive at 5M. Require the 95% upper endpoint below −.005 for both common and full-frame squared contrasts. Severe means predicted full-loss probability ≥ .5. Require both false-call and miss increases below .02 by upper limits, coverage change above −.02 by lower limit. Abstentions count as missed full losses. Empty classes, rule conflicts or incompatible weights block adoption. The hard proxy cutoffs above apply only to diagnostics.
- Planning yield is 14/3010 certified full losses per decision. Resampling 141 whole games with replacement 10,000 times (seed 916) gives empirical 2.5–97.5 percentiles .204–.776%. This is a sensitivity check. Players recur. Under the earlier hypothetical .10 paired discordance, 1,960 independent full losses would require about 421,400 decisions at that yield before clustering. Even zero misses in 14 independent trials gives a one-sided 97.5% upper rate of 23.2%. Observed restricted discordance was 12/14, all unfavorable. Increasing sample size cannot turn that observed effect into noninferiority.
- Do not open the test. Neither a calibrated candidate nor adequate independent blocks exist. A definitive enrollment count, frozen fitted models, calibrated bins and joint power simulation remain pending. Require simulations under null, harm and useful effects with actual cluster overlap, missingness and joint paths, controlled error and ≥80% joint power before locking enrollment. No interim efficacy checks.

## Reproduction and next experiment

Local Ubuntu 26.04.1, Python 3.14.4, SQLite 3.46.1, Node 22.22.1, app 50cf108a. Private workspace mode 0700. The supplied source and snapshot are unchanged. Run locally with the existing workspace.

```bash
cd ~/accuracy-p9
bash reproduce.sh
# To recompute certificates and searches in a fresh private subdirectory
bash reproduce.sh fresh
```

The wrapper checks code and engine manifests, then calls archive.py, pilot.py, extend.py when needed, controls.py, parity.py, jobs.py, target.py, challenge.py, safety.py, summary.py, stats.py, audit.py, human.py and power.py. Default mode reuses local proof lists and raw traces. The archive digest is checked on every read. The initial smoke command was python3 bench.py. Local design.md records questions and follow-ups. No identifiers, derived rows, engine assets or fitted models belong in the repository.

Next development experiment should test whether a verifier branching over multiple defensive replies raises settlement per CPU minute on the same seeded suffixes. Compare with the forcing-line baseline and independently replay all proof branches. Preserve the unrestricted best move when testing played-action coverage. Do not recommend a scoring formula or difficulty adjustment yet.
