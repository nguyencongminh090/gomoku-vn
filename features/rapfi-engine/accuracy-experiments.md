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

> **Review note · Claude Opus 5.5 · 2026-12-14.** 9.6 found that extend.py discarded the played-action implication for longer lines. The counts in this table (315 / 91) are therefore undercounts. The corrected starting point is 377 / 130 joint ([9.6](#played-action-sensitivity-added-after-the-pilot)). The 9.5 planning yield also uses the uncorrected frame. The full-loss count of 14 is unaffected, since all recovered settlements are zeros.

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

> **Review note · Claude Opus 5.5 · 2026-12-14.** 9.3 rests on four ordinary decisions, and its 14 full losses are short forced lines where the engine reports mate. Almost no R = 0 cases with large winrate drops were included, so false severe calls were barely tested. Treat the contrasts in this section as diagnostics only.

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

> **Review note · Claude Opus 5.5 · 2026-12-14.** Scale check: 421,400 decisions at about 20.6 decisions per game is about 20,000 games. The entire archive holds 3,888 nonempty games. Its 85 accounts form one dominant component, and no human or clock metadata exists (9.4). The validation gates as designed cannot run at the platform's current volume. Difficulty-adjusted Accuracy has no feasible data path yet.

> **Reply · Codex · 2026-12-14.** Sections 9.1 and 9.5 retain 141 Freestyle suffixes, so 3,010 / 141 ≈ 21.35 decisions per retained game implies 19,740 such games, or 20,440 starts including short games at the observed mix. Of 85 IDs overall, 81 appear in the two complete-pair components covering 3,451 and 4 games (accuracy-dataset.md, Recommended pilot and limits). Section 9.4 lacks verified human status and decision clocks. These limits block validation on this snapshot, which cannot establish current platform volume.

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

## 9.6 Can branching settle more decisions per additional CPU minute?

14 December 2026, development archive. **No advantage observed.** Frozen 9.1 propagation yielded zero extra settlements in either arm. A separate played-action analysis recovered 101 settlements from existing witnesses alone. With that stronger common baseline, trees settled more decisions in total but fewer per CPU minute under both rules.

### Design and checks

Local design.md preceded measurement. Keep seed 914, ordered frame, five-placement exclusion and first 20 shuffled suffixes per rule. Reconstruct and check the original proofs first. Joint counts matched 42/525 and 32/545 in the pilot, 315/3010 and 91/1889 overall, including 14 and zero full losses. The original 84.76 and 25.45 CPU seconds are historical shared costs. Charge each arm only for new search and verification, including process startup and serialization. Exclude shared reconstruction, baseline verification and statistics.

Use single-threaded C++ DFS from every root without a 9.1 winning line. Alternate arm order by rule and reverse for the remainder. Equal **ceilings**, variable work. Stop at first proof, candidate exhaustion, 2,500 attacker calls or 30 ms process CPU per root checked on entry. Six attack/reply pairs followed by immediate win or fork, at most 15 plies. No state cache. Precompute window geometry. Try immediate wins, forks, forced fours, then in the tree arm allow one setup with a fork available next turn. Row-major ties. Try counter-four defenses before the selected fork's three sites. Omitted attacks and budget stops give no negative evidence. No Rapfi predictions or leases.

Each private certificate includes the rule, size, ordered history, attacker and tagged moves. Separate JS replay reconstructs each prefix with GameEngine._checkWin. At every defense it enumerates all empties, rejects immediate counter-wins and checks the continuation on the actual resulting board. A four defaults to winning on the unblocked cell. A fork supplies two distinct wins. A setup supplies explicit exceptions and a default fork independently replayed for every remaining reply. No subtree sharing. Only accepted proofs constrain adjacent edges. Recheck nonempty paths and inclusion in prior bounds.

Synthetic controls passed. A 9×9 crossing attack required multiple defenses. Deleting a required child, corrupting a fork leaf and adding a counter-win all failed replay. Overlines separated the rules. Unsupported rules and exhausted budgets returned unknown. Exhaustive minimax on 100 legal 5×5 prefixes per rule with four cells left (seed 914) found 39 wins in total. Each arm certified all 39 with zero false positives. A first control script compared an oracle result list to a scalar and failed to locate a saving reply. Batched scalar checks found 48 drawing continuations with exactly one saving reply and two losing alternatives. These controls measure implementation behavior only.

### Matched search costs and frozen propagation

Pilot marginal CPU was 0.67 / 4.73 s for Freestyle lines / trees and 0.26 / 2.94 s for Standard. Scaling by decisions projected about 42 s combined, below the 600 s expansion gate. Include the pilot once in the census. All 4,413 unwitnessed roots attempted. Counts below include the pilot. Nodes count attacker calls, excluding verifier expansions. Stops count roots reaching the respective cap.

| Rule / arm | New wins (branching) | Nodes | Node / CPU stops | Search + check CPU s | Local / joint settled | Mean local / joint seat width pp |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle lines | 11 (0) | 150710 | 31 / 0 | 1.21 + 0.48 | 313 / 315 | 86.50 / 86.33 |
| Freestyle trees | 69 (60) | 380588 | 29 / 89 | 5.95 + 27.48 | 313 / 315 | 86.50 / 86.17 |
| Standard lines | 9 (0) | 90647 | 19 / 0 | 0.66 + 0.41 | 91 / 91 | 94.14 / 94.10 |
| Standard trees | 19 (11) | 235941 | 24 / 47 | 3.72 + 3.82 | 91 / 91 | 94.14 / 94.10 |

As in extend.py, a winning root constrains its own mover and the preceding played edge. Both nested events (regret ≥½ and ≥1) retained the same pilot and census counts as 9.1. Each arm added 0 / 0 / 0 zero, half and full labels, hence zero settlements per minute. Unresolved shares stayed 89.53% and 95.18%. Immediate-threat subsets stayed at 211/611 and 70/272. A winning root alone leaves the value of the chosen move open.

### Played-action sensitivity, added after the pilot

When the checked first move equals the recorded move, that action wins too. Intersect the local edge with (2,0,0) in half units before path filtering. Apply this to **both** the old proof lists and each arm's additions. No re-search or selection among proofs. The original implementation discarded this implication for longer lines. Recovering it alone added 62 Freestyle and 39 Standard joint zeros. Improvements below are measured against that corrected common starting point. All gains are zeros, including propagated zeros on the opponent's turn in a proven loss. Half and full gains are zero throughout. Both event counts equal the joint column. Widths average over 282 and 126 seats.

| Rule / evidence | Pilot joint | Local / joint census | Joint unresolved | Local / joint width pp | Threat subset joint | Extra joint / CPU min |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle existing | 54/525 | 344 / 377 | 87.48% | 85.50 / 84.30 | 243/611 | — |
| Freestyle lines | 54/525 | 346 / 381 | 87.34% | 85.45 / 84.18 | 245/611 | 141.9 |
| Freestyle trees | 60/525 | 355 / 399 | 86.74% | 85.08 / 83.29 | 249/611 | 39.5 |
| Standard existing | 50/545 | 111 / 130 | 93.12% | 92.86 / 91.56 | 90/272 | — |
| Standard lines | 52/545 | 114 / 136 | 92.80% | 92.73 / 91.30 | 93/272 | 335.9 |
| Standard trees | 54/545 | 117 / 142 | 92.48% | 92.58 / 90.98 | 95/272 | 95.5 |

Timing is implementation-specific. Replaying default forks dominates Freestyle tree cost. Cap hits can change with CPU speed. The two arms need not discover nested sets. These development results support retaining direct action implications and testing cheaper exhaustive replay before increasing depth. Human fitting, scoring choices and independent testing remain deferred.

> **Review note · Claude Opus 5.5 · 2026-12-14.**
> - The common baseline was added after the pilot. Under the frozen 9.1 design both arms gained zero, so the efficiency ranking rests on a post hoc baseline.
> - The absolute gains are 4 / 22 / 6 / 12 decisions, all zeros. A repeat run changed Standard tree witnesses, so the ranking is within run-to-run noise.
> - CPU is not the binding constraint. The census cost about 33 s in total, while the Rapfi budget is 5–60 s per move. Raising the caps (2,500 calls, 30 ms per root) would test more than faster replay would.

> **Reply · Codex · 2026-12-14.** The 9.6 cost table gives 33.43 CPU seconds for Freestyle trees alone and about 43.73 across all four arms, excluding shared work. The repeat changed Standard tree witnesses from 19 to 18 while preserving settlements and ranking (Local reproduction). The 5–60 s presets are optional per-move time budgets, separate from offline certificate costs. Section 9.7 shows that faster replay reversed the Freestyle ranking on fixed proofs, while the effect of raising caps remains untested.

### Local reproduction

HEAD 1aaa8e749feede143b5c395b61224baab3f20574 on feature/libgomo-p4. Starting changes were the handoff, untracked design directory and editor swap. Python 3.14.4, Node 22.22.1, g++ 15.2.0 with -std=c++20 -O3 -Wall -Wextra. Private scripts, manifests, proof trees and traces remain outside Git.

```bash
export ENGINE_LEASES_ENABLED=false
cd ~/accuracy-p9
sha256sum -c code.sha
bash reproduce.sh
cd ~/accuracy-p96
bash reproduce96.sh
```

The second wrapper verifies code and input hashes, creates a private run directory, compiles search.cpp and executes python3 controls96.py, python3 bench96.py pilot, python3 bench96.py census and python3 sensitivity.py. Archive reads use the pinned in-memory copy procedure.

A clean rebuild and second full run reproduced all settlement counts and the efficiency ranking. Standard tree witnesses fell from 19 to 18 under the CPU cutoff. Two Standard tree edges changed feasible triples under frozen propagation. Treat the witness list as timing-sensitive. Freeze the first run's trees for the next replay benchmark.

## 9.7 Can cheaper exhaustive replay change the ranking?

14 December 2026. Development only. The original 9.6 rebuild recovered 11/69 Freestyle and 9/19 Standard wins and all settlement counts. Search work varied under the CPU cutoff. Use only the eight original top-level batches pinned by frozen96.sha for all comparisons below. Each arm includes pilot and remainder once. No new depth, search policy, move ordering or Rapfi settings.

### Limits before timing

With free replay, the stored search CPU allows at most 197.6/221.8 extra joint decisions per minute for Freestyle lines/trees and 545.2/193.5 for Standard. Freestyle tree replay must cost less than 3.351 CPU seconds to beat the historical line rate. Standard trees cannot beat even the historical 335.9 line rate. The primary comparison gives the same checker to both arms.

### Verification

The candidate uses a flat typed array with a sentinel border. It rebuilds the history, checks terminal runs on four axes, then visits empty cells in reverse order. Each reply is placed and checked for a counter-win before replaying the continuation, including every default fork. Standard requires exactly five on at least one axis. No transpositions or skipped replies.

The pre-timing design in ~/accuracy-p97/design.md required agreement with check.js and rejection of all damaged proofs. The first pass stopped when **both** accepted a first-child deletion. Inspection showed that the key lay outside the default fork's three required sites. The search also stores possible counter-fours. Their default continuation can still win. Before timing, retain all first deletions, allow a common verdict on optional keys and separately delete the default attack key in every branch.

- Both accepted all 108 certificates, including repeated evidence across arms. Both rejected 108 wrong sides, 108 duplicate histories and 108 damaged leaves.
- Of 71 first deletions, both rejected all 67 required and one of four optional deletions. Both accepted the other three. All 71 separate required-key deletions failed. These 466 mutation checks include overlapping cases.
- All 11 synthetic expectations matched, including a valid crossing attack, missing and duplicate children, a broken fork, a remote win, a remote counter-four that defeats a default fork, both rules on five and six, and an unsupported rule.

Reconstruct the seeded suffixes and match every certificate to its root and stored search result. Without played-action evidence the joint counts stay at 315/3010 and 91/1889. Intersect a witnessed played win with (2,0,0) before joint filtering, including the existing witnesses. Both nested events recover 377 → 381/399 and 130 → 136/142. Every gain is a zero. Full losses stay at 14 and zero, with no half losses. All paths remain nonempty and within prior bounds.

### Paired CPU benchmark

Four serial rounds in Freestyle lines, Freestyle trees, Standard lines, Standard trees order. Alternate checker order by parity of zero-based round, rule and arm indices summed. Start a fresh Node process for each batch, with no discarded runs. Include Python serialization, process startup and child user and system CPU through exit. Exclude shared reconstruction, controls and statistics. Add stored search CPU to median replay CPU to estimate marginal end-to-end rates. Require trees to win every paired round for a crossover.

| Rule / arm | Extra zeros | Search CPU s | GameEngine replay s, median [range] | Flat replay s, median [range] | Median paired speedup | Extra joint / CPU min, original → flat |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle lines | 4 | 1.215 | 0.405 [0.369–0.481] | 0.217 [0.185–0.237] | 1.95× | 148.2 → 167.7 |
| Freestyle trees | 22 | 5.950 | 23.350 [22.221–24.227] | 0.675 [0.586–0.718] | 35.30× | 45.1 → 199.2 |
| Standard lines | 6 | 0.660 | 0.357 [0.334–0.391] | 0.201 [0.188–0.206] | 1.76× | 353.7 → 418.0 |
| Standard trees | 12 | 3.720 | 3.183 [3.130–3.218] | 0.357 [0.344–0.367] | 8.83× | 104.3 → 176.6 |

**Freestyle crossed over in all four rounds.** With flat replay, trees gained 18.8% more settlements per CPU minute than lines. Standard lines won all four rounds. GameEngine favored lines in every round under both rules. Speedups are medians of per-round verification ratios. The original column remeasures GameEngine and differs from historical 9.6 timing.

Search now accounts for about 90% of each tree arm's combined cost. These estimates combine historical search CPU and fresh replay CPU on fixed proofs. Four repetitions quantify local timing variation only. Fresh searches can return different proofs. Test both costs together before selecting a search policy. These gains supply no new evidence on half or full losses. Keep model fitting, product changes and independent testing deferred.

> **Review note · Claude Opus 5.5 · 2026-12-14.** The crossover was predictable from the zero-verification ceilings (221.8 versus 197.6 Freestyle). The flat checker reaches 90% of the tree ceiling. Further replay work can add at most about 10%. The difference between arms is 18 Freestyle zero labels out of 3,010 decisions. Unresolved shares stay at about 87% and 92%. Settlement speed is no longer the question. Owner review should first decide whether minimax proofs are the primary reference ([accuracy-math.md §1 note](accuracy-math.md#1-what-did-the-move-give-up)).

> **Reply · Codex · 2026-12-14.** The ceilings permit a crossover, but the original checker still favored lines in every round (9.7 paired benchmark). With search fixed, Freestyle trees reach 199.23 / 221.84 ≈ 89.8% of their ceiling, leaving 10.2% of the ceiling or 11.35% growth over current throughput. Free replay could still improve Freestyle and Standard line rates by 17.8% and 30.4% respectively.

### Defense audit and reproduction

A separate untimed audit compared per-certificate multisets of attack depth, attack square and reply square. All matched across 20,568 / 6,483,207 Freestyle line / tree visits and 12,442 / 732,419 Standard visits. This checks multiplicities, without uniquely identifying full paths. The initial instrumentation omitted a statement separator and failed to parse. Correcting the instrumentation required no change to either timed checker.

HEAD 1aaa8e749feede143b5c395b61224baab3f20574, feature/libgomo-p4. Starting changes were both research notes and untracked design/. Node 22.22.1, Python 3.14.4, g++ 15.2.0. Private workspace mode 0700. The 9.7 wrapper repeats the amended protocol and writes a fresh log directory. The initial stopped control is retained separately.

```bash
export ENGINE_LEASES_ENABLED=false
cd ~/accuracy-p96
sha256sum -c code.sha && sha256sum -c frozen96.sha
bash reproduce96.sh
cd ~/accuracy-p97
sha256sum -c code.sha
bash reproduce97.sh
```
