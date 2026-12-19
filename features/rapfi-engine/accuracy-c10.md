# C10 · Complexity, Accuracy and agreement with Rapfi

17 December 2026 · Development study · [Handoff](accuracy-research-handoff.md) · [Definitions and proofs](accuracy-c10-theory.md) · [Prior archive experiments](accuracy-experiments.md)

**Main result.** On later games, adding Top 10 entropy to context, best value and a flexible second gap did not improve prediction of exact agreement in either rule. The differences were small and sensitive to the reference search. The archive has **zero verified unaided or assisted decisions with decision clocks**. All player-related numbers below describe recorded moves under reconstructed ownership. The study establishes no human difficulty scale, assistance likelihood ratio, review threshold or finding about any account.

| Owner question | Evidence in this study | What would distinguish the remaining hypotheses? |
|---|---|---|
| Does complexity affect Accuracy? | Mean positive loss fell across increasing entropy bands in both rules. Exact hits did not follow a common monotone trend. The selection of positions and value saturation matter. | Assign matched positions to independent verified players under controlled clocks. Estimate both directions and curvature on new players. |
| Are tactics and strategy distinct? | At identical four-ply survival counts, immediate and latent threats differed. Quiet positions with five near-best moves occupied different numbers of sectors. | Have blinded experts group plans by future threats and plausible replies. Measure agreement and variation within tactical strata. Spatial spread alone does not validate strategy. |
| What does the ranked distribution add? | Top 2 entropy is redundant at fixed temperature. Top 10 varies at fixed second gap. Its extra variation failed the primary predictive check. Some secondary value contrasts improved against a weak baseline. | Repeat with independent reference evidence, stable tie treatment and a baseline competitive with the training mean. |
| Do pattern interactions help? | Equal window counts hid different numbers of winning sites and saves. Adding overlaps to counts gave opposite small changes in exact-hit error by rule. | Test interaction effects on a sample that includes forcing positions. Only 7/247 complete profiles had a survival fraction below one. |

## Design and evidence

Before smoke testing, record the private protocol (SHA-256 `91e6ec92dc9dd781bf251efc8e2ce642aba8e7e72e17d520cf710bc96e794e02`). This is a local development freeze, without an external timestamp. The [Phase 9 pilot](accuracy-research-handoff.md#starting-result--why-top-2-is-insufficient) reproduced 15 pairs in 20 traces, 14 with mate, three with a deeper incomplete iteration. None of those selected traces enter the new calculations. Games can recur from earlier research.

Verify Phase 9 code, original assets, NNUE configuration and weights using the original manifest conventions. Check the supplied 12 December snapshot digest and in-memory SQLite quick_check. The decoder and GameEngine replayed 5,931 placements across 209 explicit-rule games without layouts. Exclude Standard 19×19 (18 games without compatible weights) and five Freestyle games with no suffix. Drop the first five placements because Swap2 actors are unknown. Within each game in start/key order use Python Random(1017) once per available phase to choose one uniform index. Weight each sampled decision equally. Longer games contribute more phases. These estimates target the sampled game-phase mixture.

| Rule | Games | Prior stones 5–11 | 12–23 | 24+ | Total complete / sampled |
|---|---:|---:|---:|---:|---:|
| Freestyle 15/17/19/20 | 141 | 95/141 | 55/135 | 17/69 | 167/345 |
| Standard 15 | 45 | 38/45 | 29/45 | 13/35 | 80/125 |

Use the pinned native Rapfi 0.43.02 (clang++ 21.1.8, AVX512 VNNI), mix9svq per rule with load confirmation, default 32 MiB TT, cold process per search. Send YXBOARD in recorded order, mover as SELF, RULE 0/1, THREAD_NUM 1, STRENGTH 100, STYLE 0, SHOW_DETAIL 2, MAX_NODE, YXNBEST. No root restrictions, time command or top-up. Up to three concurrent workers in the main batch. On the six-stone bench.smoke control, K = 10 at 20k took 168/171 ms wall including startup, 42/37 ms reported search, deepest complete depths 9/8. Subsequent notation gives Freestyle first.

- **A** supplies predictors from 20k nodes, **B** supplies outcomes from a separate 60k search. Both request 10. Take the deepest depth with all ten indices, ten distinct empty first cells and reported WINRATE. Sort by decreasing printed winrate, then emission index. Use the same sorted iteration for K = 2, 5, 10. A shorter list abstains for this endpoint. In particular, an unrestricted request does not force the engine to enumerate every legal move.
- **M** means the recorded move is the designated first of B. **E** means equal printed EVAL to first within B. **W** means at most 2 pp below first in B. All equal EVAL pairs had equal displayed winrate. When B is complete but the played move is absent, M is zero and E and W are unknown. If B itself is incomplete all three abstain. Thresholds 0, 2 and 5 pp are sensitivity settings without an externally calibrated tolerance.
- **C** and **D** are separate 60k single-PV searches before and after the recorded move. Use the latest complete reported value. Use exact terminal utility after a board win (25 Freestyle and 4 Standard sampled wins) and evaluate the board for external endings. With mover values in pp, **L** = max(0,C+D−100) and Accuracy = 100−L. This reproduces the [v2 algebra](../../client-v2/src/accuracy-score.ts) at a research budget. The product's build, budget and stop-evidence gates were not tested.
- **Wc** uses D minus the opponent value after B's first move, at most 2 pp. Evaluate that child with the same single-PV budget, reusing D on identical moves (121/47 additional searches). The one-sided comparison includes moves evaluated better than the reference. It covers off-list choices and can disagree with W even in-list. Equal ceilings allow different depths and early stops.

### Coverage and reference stability

All 223 short A requests also fell short at B, with reported NUMPV from 1 to 9. None of the 89/20 boards with an immediate win for either color yielded ten. Mean L on included versus excluded decisions was 12.77 vs 5.99 pp and 10.38 vs 5.32 pp. Single-PV first hits on those groups were 60/167 vs 119/178 and 34/80 vs 24/45. A complete-profile sample systematically omits tactical situations.

| Rule / run | Complete | Depth min / median / max | Exact TOTALNODES summed at last complete ten | Deeper partial | Any mate / endpoint | Top changed since previous complete | First after sorting differs from PV 0 |
|---|---:|---|---:|---:|---:|---:|---:|
| Freestyle A | 167 | 5 / 8 / 27 | 2,718,724 | 152 | 51 / 51 | 41 | 30 |
| Freestyle B | 167 | 5 / 10 / 27 | 7,593,233 | 154 | 70 / 70 | 42 | 32 |
| Standard A | 80 | 5 / 8 / 26 | 1,348,630 | 71 | 16 / 16 | 28 | 21 |
| Standard B | 80 | 8 / 10 / 26 | 3,800,296 | 69 | 21 / 21 | 19 |

Rounded final node totals over **all** searches in millions for A/B/C/D/extra child were 5.143/15.011/13.863/12.791/5.729 and 2.088/6.154/5.900/5.658/2.706. Absent final summaries had zero TOTALNODES. Exact PV counters exclude subsequent work. A deeper partial, reranking or tie handling can separate a designated first from the final coordinate. B differed from that coordinate 37/167 and 15/80 times. In B, 57/14 top pairs tied on winrate but only 28/6 tied on raw EVAL.

**Dependence audit.** Every A sequence was a prefix of B on PV index, count, depths, node counters, evaluation, winrate and line. Cold restarts did not create independent search errors. From A to B the designated first changed 68/167 and 32/80 times. Mean absolute changes in second gap were 3.64/5.59 pp, in H₁₀ 0.303/0.450 bits. Near-best counts changed 83/34 times. B and single-PV C differed on first choice 56/30 times.

**Post hoc orientation check.** Rotate all histories 90°, repeat B and transport coordinates back. All board-only feature vectors agreed under rotation. The same 167/80 profiles qualified. First choice changed 72/167 and 34/80 times, flipping M on 29/167 and 16/80. W flipped on 15/140 and 14/73 jointly observed cases. Even at the deepest depth shared by both orientations, first changed 70/167 and 35/80 times. Restrict further to positive second gaps on both sides and no mate or endpoint anywhere in either list, and 52/89 and 24/53 still changed. This tests the composite of orientation, search and evaluator. It cannot attribute instability to a particular component.

## Distribution and recorded choices

Mean profile statistics for A. H is in bits, T in pp and N counts values within 2 pp. D is the mean of per-position effective counts at T = 5.

| Rule | K | H at T = 2 | H at 5 | H at 10 | N | D |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle | 2 | .687 | .811 | .898 | 1.58 | 1.79 |
| | 5 | 1.340 | 1.698 | 1.977 | 2.55 | 3.62 |
| | 10 | 1.637 | 2.175 | 2.629 | 3.29 | 5.68 |
| Standard | 2 | .504 | .718 | .865 | 1.36 | 1.69 |
| | 5 | .875 | 1.430 | 1.870 | 1.79 | 3.02 |
| | 10 | .982 | 1.726 | 2.452 | 2.03 | 4.09 |

With zero second gap H₂ was always 1, while H₁₀ ranged from 1.122 to 3.322 over 45 Freestyle cases and 1.008 to 3.322 over ten Standard cases. Only five and zero were free of mate and endpoints. Among clean Freestyle A profiles an exact zero-gap pair gave 1.122 vs 2.604 bits. A clean Standard near-match at 1.7089 vs 1.7117 pp gave 2.985 vs 1.555 bits. These are illustrative selections. The algebraic entropy and tail identities passed on both A and B for all temperatures and both shorter prefixes.

| Outcome | Freestyle observed | Full sample bounds | Standard observed | Full sample bounds |
|---|---:|---:|---:|---:|
| M | 46/167 | .133–.649 | 33/80 | .264–.624 |
| E | 58/145 | .168–.748 | 35/73 | .280–.696 |
| W | 88/145 | .255–.835 | 41/73 | .328–.744 |
| Wc | 121/167 | .351–.867 | 51/80 | .408–.768 |
| Mean L | 9.270 pp / 345 | observed throughout | 8.558 pp / 125 | observed throughout |

Bounds allow either outcome for each unobserved decision under a hypothetical complete measurement. On the B-complete subset alone W spans [88,110]/167 and [41,48]/80. W without M contributes 42/145 and 8/73. Varying tolerance 0 → 2 → 5 gives W hit counts 77 → 88 → 96 and 37 → 41 → 44. Wc gives 110 → 121 → 130 and 49 → 51 → 53. In-list W and Wc disagreed 27/145 and 10/73 times. Off-list Wc held on 10/22 and 2/7. The signed consecutive change was negative on 28/345 and 21/125 before flooring.

| A entropy band | Freestyle n / mean L / M hits / Wc hits | Standard n / mean L / M hits / Wc hits |
|---|---|---|
| Below 1 bit | 30 / 28.34 / 13 / 17 | 20 / 18.81 / 10 / 11 |
| 1 to below 2 | 37 / 25.03 / 9 / 18 | 28 / 11.58 / 10 / 15 |
| At least 2 | 100 / 3.56 / 24 / 86 | 32 / 4.06 / 13 / 25 |

High entropy can mean many acceptable choices or many saturated losses. A contained a mate in 42/100 and 11/32 high-band cases. A large loss from a near-zero reference is mechanically impossible. These raw bands cannot isolate human difficulty.

### Legal controls

Separate 15×15 alternating controls, zero-based coordinates, Black to move. Construct White's horizontal row at y = 7 with x in (5,6,8,9). Cross it with the same vertical offsets at x = 7 or 12. Place Black on y = 0 at x = 0,2,…,14. For each color and rule, three- and four-stone window counts are identical across the pair. White has two four-stone windows in each. Crossing them gives one winning square and one save. Separating them gives two winning squares and no save.

For an obvious block use the row and White fillers (2,3),(3,12). For a latent defense use offsets (5,6,8) on both crossing lines through (7,7). Use Black fillers (0,0),(4,0),(8,0),(12,0),(0,13),(4,13). In both cases only (7,7) survives four plies, despite one versus zero immediate White wins. The binary survival gap between first and second is one in each. **Matching engine gaps failed.** Neither produced ten, and only the latent case produced two at both budgets, with −M8 and −M4 both printed as 0. The initial latent construction used the first six even Black cells on row zero. It had six saves because of five counter-threats. Retain it as a failed uniqueness prediction.

The window algorithm agreed with an independent directional scanner on these boards, overline and counter-win tests and 60 seeded legal 7×7 prefixes per rule. The project's GameEngine._checkWin agreed on immediate counts across 282,858 empty-cell/color tests on all 470 roots. Among profiles with no immediate wins, every move surviving four plies and all first five within 5 pp, sector counts ranged 1–4 in 62 Freestyle cases and 2–4 in nine Standard cases. No blinded plan labels were available.

## Predictive checks on held-out games

Hold out the latest ceil(one third) games per rule by start. Require earlier games to end before the cutoff. Of 94/30 earlier games, remove 3/1 sharing the colored five-stone opening under any square symmetry with test. No sampled pre-move board overlapped under the same rule, side, size and color check. This does not eliminate shared preparation. Known returning IDs numbered 3 of 9 and 2 of 3 later IDs. In Freestyle the complete training set had zero 15×15 rows while test had 12/66. All data had been available to earlier development studies.

Use only common A, B, L and Wc rows. For W also require the recorded move in B. Available training → test games (rows) were 67 (97) → 44 (66) and 28 (58) → 13 (20). For W these were 61 (82) → 41 (60) and 28 (55) → 11 (16). Each test game is intact. Use training means and population SDs for scaling, scale constant columns by one. Fit squared error summed over rows plus 10 times squared slopes, intercept unpenalized. Clip event predictions to [.01,.99], and L/100 to [0,1]. No hyperparameter selection. The baseline contains board size, previous stone count, mover, two phase indicators, A best value, g₂ and positive hinges at 1, 5, 15 and 40 pp. The primary directional prediction was lower M Brier after adding H₁₀ at T = 5.

### Primary and secondary comparisons

Each entry gives baseline → baseline plus H. Differences use unrounded values. Lower is better. Event error is Brier, loss error is MAE in pp. Brackets give 2.5–97.5 percentiles of 2,000 paired resamples of **test games**, using seed 1019, retaining every sampled decision in each drawn game and holding training fixed.

| Endpoint | Freestyle error | Change [game range] | Standard error | Change [game range] |
|---|---|---|---|---|
| M | .22908 → .23061 | +.00153 [−.00416,.00673] | .23386 → .23414 | +.00027 [−.00072,.00123] |
| W | .31263 → .28404 | −.02859 [−.04646,−.01094] | .22705 → .23222 | +.00517 [−.01848,.03202] |
| Wc | .31262 → .28266 | −.02996 [−.04828,−.01407] | .21781 → .21198 | −.00583 [−.02075,.00861] |
| L | 21.045 → 18.367 | −2.678 [−3.854,−1.497] | 7.710 → 7.297 | −.412 [−1.477,.588] |

On M, natural-log loss changed .699 → .735 and .663 → .664. Mean predicted minus observed probability changed −.056 → −.059 and −.083 → −.083. On W the log losses were 1.071 → .918 and .647 → .662, with mean errors −.064 → −.056 and −.133 → −.133. On Wc the corresponding figures were 1.159 → 1.010 and .624 → .609, mean errors −.185 → −.182 and −.076 → −.067. These are checks of calibration in the large only. M had 21/66 and 8/20 hits, W 36/60 and 9/16, Wc 50/66 and 13/20.

**Uncertainty by player proxy.** Resampling known mover IDs for the primary contrast gives −.00042 [−.00345,.00332] on 48 rows from nine IDs and +.00027 [−.00194,.00061] on 20 rows from three IDs. On both-known rows connected by shared accounts there were only three components (34 rows) and one (20 rows). The Freestyle contrast there was +.00088 [−.00367,.00738]. Standard has no between-component estimate. Game resampling ignores repeated people, mover resampling ignores opponents and shared games, and small cluster counts undermine interval calibration. See [Cameron and Miller on clustered inference](https://facultysites.dss.ucdavis.edu/research/Cameron_Miller_2015_February.pdf). Treat every range as a sensitivity diagnostic. No population rejection, equivalence claim or multiple-comparison discovery is warranted.

**Disjoint accounts.** Shuffle sorted known IDs per rule with Python seed 1018, reserve the last ceil(one third), discard games crossing the boundary. Of 53/45 both-known games, 15/2 were training and 7/8 test, without further symmetry exclusions. After coverage Freestyle retained 12 games (18 rows) → 6 (7 rows), all test rows from just one pair. M changed .16660 → .16373, W .17254 → .16851, Wc .21836 → .17873 and L 9.820 → 9.981. Standard had one usable training game. The supplemental leave-pair-out design retained only four pooled test games with ten or more training games per fold. Both Standard designs failed the 10 training / 5 test game minimum. No credible claim of transfer to unseen people follows.

### Which additions mattered?

Later-game M Brier changes relative to baseline, except where indicated. The full model includes all additions. The private fit.log includes all four endpoints, every group removal, log losses, mean calibration errors and cluster diagnostics.

| Added features | Freestyle | Standard |
|---|---:|---:|
| N at ε = 2 pp and K = 10 | +.00036 | −.00169 |
| Gaps 3 through 10 | −.00118 | −.00949 |
| Immediate counts and survival | +.00537 | +.00273 |
| Three/four window counts by color | +.00243 | +.00420 |
| Overlaps added to counts, relative to counts | +.00529 | −.00121 |
| Sectors, all five and within 5 pp | −.00354 | +.00058 |
| Full | +.00688 | −.00964 |
| Remove H from full, relative to full | +.00060 | +.00348 |
| Remove overlaps from full, relative to full | −.00678 | −.00042 |

Every game range in this table crosses zero. In particular the incremental overlap ranges are [−.01218,.02369] and [−.00544,.00296]. The finite-horizon counterexample establishes information about defense even if a small regression cannot use it.

### Sensitivity checks after seeing the first fits

- **Weak baseline.** Predicting the training M rate gave .22195/.24019. For W and Wc it gave .24001/.24638 and .18812/.22836. The apparent Freestyle gains on both value events still lost to these constants. Always predicting zero L gave MAE 13.205/9.688. For Freestyle it beat both fitted loss models. Adding best-value hinges at 10, 25, 50, 75 and 90 pp reduced the incremental Wc gain from H to −.00705/−.00296 with both game ranges crossing zero.
- **Curvature and reference.** Adding H plus hinges at 1 and 2 bits gave M Brier .23073/.24313. Excluding all A or B mate/endpoint profiles and refitting gave H changes −.00240/+.00147 on 40/17 later decisions. Using the rotated B reference gave −.00179 [−.00932,.00531] and +.01241 [−.00702,.02999]. With single-PV C as first choice on the original common sample, changes were −.00100/−.00150. None established a stable improvement.
- **Missing choices.** With fixed W fits, assigning every possible binary W to the six/four missing later decisions within complete B puts the augmented-minus-baseline Brier contrast in [−.03125,−.02224] and [−.00594,.01046]. This [paired bound](accuracy-c10-theory.md#3-what-would-a-predictive-improvement-prove) cannot cover the 223 missing profiles. Matched Wc remains a distinct endpoint.
- **Include short lists.** On all later decisions (119/39), predicting C agreement from size, phase, stone count and side alone gave .28758/.25854. Adding tactics gave .27278/.26993. Adding counts gave .28011/.27553, then overlaps .28032/.27872. Constant training rates gave .24979/.24894. Even a favorable change against context alone can leave a poor predictor.

## Reproduction and next test

Private workspace `~/accuracy-c10`, mode 0700, with scripts, plans, manifests and traces outside git. Ubuntu 26.04.1, i7-1165G7, Python 3.14.4, NumPy 2.5.3, Node 22.22.1, gomoku-vn HEAD `049175d5e63a20c6fa0d5ff0b7c3eb390971b5b7`. Native binary SHA-256 `ec8b5e8ed6b44365f30999dd2f2516f352b188d99023bf7fb7906fdfef449917`. No source-build or WASM equivalence assumed. Requires local access to the same pinned backup and assets.

```bash
# From the Rapfi workspace
python3 notes/accuracy_top2.py "$HOME/accuracy-p9"
cd "$HOME/accuracy-c10"
bash reproduce.sh
# To recompute searches into a fresh private subdirectory
bash reproduce.sh fresh
```

The wrapper verifies inputs and frozen traces, replays the archive, runs controls and checks aggregate logs. A separate cold rebuild matched all retained INFO fields excluding speed and elapsed time, plus final coordinates, for 2,021 main searches including two repeats, two smoke tests, 40 control searches and 470 rotations. Both first sampled A repeats agreed, including the Freestyle short list. Timing is descriptive. The protocol, supplement, audit plan and rotation plan preserve the order of decisions. The supplement added the pair fallback and descriptive bands. Orientation, strongest baselines, same-depth comparisons and missing-outcome fit bounds were exploratory. The failed latent setup was retained as a counterexample.

**Next experiment.** Freeze new boards and estimate reference disagreement across orientations, budgets and an independently evaluated reference before interpreting similarity. Include explicitly forced and quiet strata with an outcome defined even when ten candidates are unavailable. For human inference, collect consented verified unaided and controlled assisted sessions with independent players, pregame strength, actual decision clocks, opening exposure, actor assignment and randomized matched boards. Define difficulty on separate unaided participants, then estimate the [hard/easy log-ratio interaction](accuracy-c10-theory.md#3-what-would-a-predictive-improvement-prove) separately for exact and value hits. Require support for both conditions in both strata, misses as well as hits, independent player and position blocks, a prespecified useful effect and simulation-based power before a new test. The current snapshot cannot supply these labels.
