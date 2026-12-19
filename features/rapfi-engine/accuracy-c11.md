# C11 · Can the provisional group contrast be tested?

17 December 2026 · [Handoff](accuracy-research-handoff.md) · [Derivations and counterexamples](accuracy-c11-theory.md) · [Frozen C10 study](accuracy-c10.md)

**Inconclusive for both group hypotheses.** Zero eligible games contain a designated side. Even the broadest identity check leaves zero. Neither the overall excess in agreement nor its change with difficulty can be estimated. There is no group p-value, evidence for or against the labels, or basis for a decision about any account.

**Two findings about the measurement.** In a new paired engine experiment a quarter-turn changed the single-PV first choice on 41/64 quiet Freestyle boards and 0/64 immediate defenses. In a separate check across both rules, 42/128 immediate defenses incurred positive consecutive loss even though every alternative provably lost. These findings concern the reference and the score. The study made no changes to scoring, review or deployment.

## Eligibility before scoring

Use the [12 December local snapshot](accuracy-dataset.md) only. Verify the frozen manifests, compressed digest, in-memory SQLite quick check, decoder, replay and engine assets. Use the ordinary game table. Check tournament entries and game seats for identity conflicts only. No new searches on excluded archive records.

The project owner supplied three provisional names. The selection procedure is unknown and could already depend on engine agreement. Compare current displays, logins, historical game seats and tournament records without scores. Normalize with Unicode NFKC, case folding and whitespace collapse. Require the same unique ID in current displays and game history, with no conflicting ID in the other sources or in a broader accent, punctuation and whitespace check. Never assign a guest by name.

- One name resolved, one matched multiple IDs and one matched only after removing an internal space. Keep the latter two unresolved. Four distinct IDs form the **sensitivity set**. None of their recorded game displays differed from their current display after normalization. The snapshot cannot rule out unrecorded renames. No broad name match lacked an ID.
- Across 3,948 games, 3,888 had placements and 482 of their 7,776 seats lacked IDs. Every seat with a recorded account ID appeared in the player index. One extra index entry concerned a three-placement game outside both the candidate set and replay frame. The index alone cannot assign color.
- Flag affected games privately by final seat. Reserve games with two designated sides separately. There were none, even with broad matching. The [save logic](../../server/db/games.js) records final colors. For analysis require legal alternating replay and start only after the first five placements because opening actors are unavailable. Only the designated mover could receive the provisional label. Opponents and other players remain unlabeled.

The table pools **all possible matches**, including conflicts, solely to bound feasibility. No account-specific game totals are reported.

| Nonempty game class | Whole archive | Any broad match | Eligible broad match |
|---|---:|---:|---:|
| Unknown rule, any layout | 2,443 | 12 | 0 |
| Explicit rule with walls, with or without portals | 1,235 | 105 | 0 |
| Plain Caro | 1 | 0 | 0 |
| Plain Standard 19×19 | 18 | 18 | 0 |
| Plain Standard 15×15 | 45 | 0 | 0 |
| Plain Freestyle, all recorded sizes | 146 | 0 | 0 |
| Total | 3,888 | 135 | 0 |

The 12 unknown-rule matches comprise 11 wall-only and one wall-plus-portal game. The 105 explicit layout matches comprise 90 Freestyle and 15 Standard wall-only games. One additional empty history had a broad match. The [C10 network restriction](accuracy-experiments.md#92-do-cold-searches-repeat) excludes Standard 19×19. No imputed rule, classical fallback or cross-layout pooling. The 18 broad matches in the 209-game development replay are all excluded from the 186-game C10 sample.

### Sampling, context and support

Recreate C10 in start/key order with Python Random(1017), one uniform placement per available phase. Drop five short Freestyle games. Replay checked 5,931 placements. All retained games and all sampled positions were used in development. No independent player validation set exists here.

| Frame | Games | Prior stones 5–11 | 12–23 | 24+ | Decisions | Designated |
|---|---:|---:|---:|---:|---:|---:|
| Freestyle 15/17/19/20 | 141 | 141 | 135 | 69 | 345 | 0 |
| Standard 15 | 45 | 45 | 45 | 35 | 125 | 0 |
| Freestyle, both IDs and deduplicated | 48 | 48 | 47 | 30 | 125 | 0 |
| Standard, both IDs and deduplicated | 38 | 38 | 38 | 29 | 105 | 0 |

Require both IDs for the contrast, leaving 53 and 45 games before deduplication. Keep the earliest whole game on a repeated five-stone opening or sampled board, canonicalized over eight square symmetries with rule, size, color and turn. The full samples had 129 and 38 distinct openings and 345 and 125 distinct sampled boards. Retained account graph components numbered four and two. Never split a game or assign a mover to both arms.

Freeze the estimand after this feasibility audit and before the new engine runs. Use the [four-ply survival set](accuracy-c10-theory.md#2-tactical-pressure-interactions-and-spatial-diversity) from the pre-move board. **F** has no immediate mover win, one immediate opposing win and exactly one surviving move. **Q** has no immediate win for either side and every placement survives. The hard/easy hypothesis uses Q/F as proxies only. Other boards remain in the measurement audit.

- Match exactly on rule, size, phase, mover color, rated flag and floor of the mover's rating_before divided by 200, with missing separate. The [pre-update rating](../../server/managers/RatingService.js) is a skill proxy and can be uncertain. It was missing on 59/125 and 2/105 retained decisions. Actual decision clocks, opening familiarity and verified play conditions are unavailable.
- Among retained unlabeled decisions, F/Q counts were 14/63 and 8/69. Six and five contexts contained both proxies, only zero and one with at least two movers in each. **No context contained both groups.** Removing opponents shared by two or more broad candidates left 27 and 30 deduplicated games. Removing all their opponents left 25 and 27. No designated observations appeared under any of the 16 subsets of the four candidate IDs. This includes each single-name deletion and intentionally overinclusive assignments.
- Use equal context, mover, game and within-game weights successively as [defined here](accuracy-c11-theory.md#two-questions-with-a-common-target). Test greater overall exact agreement first, then θ = ln R(Q) − ln R(F) > 0. Use the single-PV 60k reference as primary so short lists can contribute. Repeat separately for the value events and compare mean loss differences. Include misses. Abstain on empty support, undefined logs, fewer than two movers per arm and stratum, or fewer than two independent blocks.
- Join games sharing accounts, openings or boards into blocks. The planned descriptive sign check requires consistency across missing-event bounds, block deletions, designated-account deletions and exclusion of shared opponents. Uniformly positive means directional support, uniformly negative means contradiction and all other cases are inconclusive. The eligibility gate failed before fitting or resampling. Even a stable sign could reflect [selection, intermittent use or reference bias](accuracy-c11-theory.md#label-errors-intermittent-use-and-the-reference).

## Reference audit on the 470 archived decisions

Reparse the original traces without identity grouping. A and B request ten at 20k and 60k nodes. Z repeats B after a 90° rotation. C and D are single-PV 60k evaluations before and after the tested move. Use the deepest complete iteration with distinct legal first moves, ordered by printed winrate then rank index. Preserve early stops. C10's exact-first M uses B, E matches its first raw EVAL, and W allows a 2 pp gap. An off-list move misses M and leaves E and W unknown. A short B leaves all three unknown. Wc requires the opponent value after the tested move minus that after B’s first move to be at most 2 pp. Evaluate those children with separate 60k single-PV searches, reusing identical children. L = max(0, C + D − 100) in pp with exact utility for a terminal child. See [C10 methods](accuracy-c10.md#design-and-evidence).

| Recomputed diagnostic | Freestyle | Standard |
|---|---:|---:|
| Complete B / all | 167/345 | 80/125 |
| C first hit on complete vs short B | 60/167 vs 119/178 | 34/80 vs 24/45 |
| A → B first changed | 68/167 | 32/80 |
| B → Z first changed, then at common depth | 72/167, 70/167 | 34/80, 35/80 |
| B → Z M flips, W flips on joint evidence | 29/167, 15/140 | 16/80, 14/73 |
| M, E, W | 46/167, 58/145, 88/145 | 33/80, 35/73, 41/73 |
| Wc, including off-list hits | 121/167, 10/22 off-list | 51/80, 2/7 off-list |
| In-list W vs Wc disagreement | 27/145 | 10/73 |
| Mean L on all, complete, short | 9.27, 12.77, 5.99 | 8.56, 10.38, 5.32 |

**A second support failure.** B covered 0/37 and 0/8 F boards but 162/173 and 78/80 Q boards. Thus the complete-ten design loses the entire immediate comparison even if labels become available. C covered every decision. C hits on F versus Q were 33/37 vs 66/173 and 7/8 vs 33/80. Mean L was 5.64 vs 12.29 and 0.59 vs 11.00 pp. These are unadjusted archive observations. The board classes differ in available choices, saturation and other features.

## New experiment with paired boards

Generate 64 triplets per rule on 15×15, Black to move after 12 alternating placements. Use Python Random(11171) for Freestyle and Random(11172) for Standard. Draw the two center coordinates uniformly from 5 through 9. From zero-based cells at Chebyshev distance greater than three, in x then y order, sample nine without replacement. The first six are Black stones and the remaining three are White fillers in order. Each triplet shares its Black stones and five-stone opening.

| Board | White offsets from center, then fillers | Required four-ply survivors |
|---|---|---|
| F, immediate | (−2,0), (−1,0), (1,0), (2,0), first two fillers | Center alone, one immediate White win |
| T, latent | (−2,0), (−1,0), (1,0), (0,−2), (0,−1), (0,1) | Center alone, no immediate win |
| Q, quiet | (−2,0), (−1,0), (1,1), all three fillers | All 213 cells, no immediate win |

**Recorded amendment before any new search.** The first Q template used (1,0). Filling the broken three can create two winning sites. Among the first 40 Freestyle proposals 39 had three survivors and one had two. The generator stalled. Shift that stone to (1,1) on Q only. Reject an entire triplet for an illegal prefix or failed board definition. Accept 64 of 66 and 64 of 72 proposals. The private generator uses E as the file tag for F.

The window calculation and independent ray scan agreed on all 384 survival sets. The project GameEngine accepted every history and checked 163,584 empty-cell/color combinations. Board descriptors and transported survival sets agreed after rotation. Each rule had 64 distinct opening classes and 192 distinct root classes. No such opening or root matched the corresponding C10 archive under any square symmetry.

### Primary engine hypothesis

For each board compare the single-PV 60k first move with the inverse-transported choice after (x,y) → (14−y,x). The prespecified Freestyle null was that a switch is no more likely on Q than on F. All 384 single-PV pairs were observed. Use one paired observation per triplet, a one-sided exact conditional test at .05 on all 64 pairs, and simultaneous conservative ranges for both rules. [Derivation and assumptions](accuracy-c11-theory.md#paired-engine-test).

| Rule | F switches | T switches | Q switches | Q minus F | Simultaneous 95% range |
|---|---:|---:|---:|---:|---:|
| Freestyle, primary | 0/64 | 0/64 | 41/64 | .641 | [.271, 1] |
| Standard, descriptive replication | 0/64 | 0/64 | 43/64 | .672 | [.302, 1] |

All 41 discordant Freestyle pairs switched only on Q. The exact upper tail under the null is 2⁻⁴¹ = 4.55 × 10⁻¹³. **Reject this engine null for the specified generator.** The test concerns the composite of search, ordering, evaluation and orientation. It does not isolate their causes. There were no discordant T/F pairs. This supplies no demonstration of equivalence or of human difficulty.

**Why this matters for the group hypothesis.** Two policies that always consult the same engine, one in each orientation, can have an apparent positive interaction when scored against the original orientation. The [counterexample](accuracy-c11-theory.md#label-errors-intermittent-use-and-the-reference) gives ln(64/23) = 1.023 and ln(64/21) = 1.114 here. Both policies consult equally often. Even the sign of a measured interaction needs a reference sensitivity check.

### Probe moves, budgets and value

Use a cold 20k single-PV first move as a reproducible engine probe. No participant supplied these moves. All 256 F and T probes chose the center. So did both orientations of the 60k single-PV reference. None of these boards completed ten in A, B or Z. All Q boards did. The following results condition on Q. The median last complete B depth was nine in both rules. A deeper partial iteration followed in 57/64 and 55/64 searches. Exact cumulative node counters at the last complete ten summed to 3,205,201 and 3,120,421, excluding work beyond those iterations.

| Diagnostic on 64 Q boards per rule | Freestyle | Standard |
|---|---:|---:|
| Probe equals C first, then equals rotated single first | 47, 23 | 47, 17 |
| A → B first changed, B → Z first changed | 45, 43 | 48, 52 |
| B → Z first changed at common depth, positive gaps and no mate or endpoint in either list | 39/52 | 43/55 |
| B → Z M flips, W flips on joint evidence | 16/64, 13/38 | 15/64, 16/41 |
| Mean A entropy at 5 pp, mean absolute A → B change in bits | 2.159, .639 | 1.998, .812 |
| M, E | 20/64, 24/42 | 13/64, 16/44 |
| W hits at 0, 2, 5 pp | 24, 28, 30 of 42 | 17, 23, 32 of 44 |
| Wc hits at 0, 2, 5 pp | 58, 62, 64 of 64 | 60, 63, 64 of 64 |
| Off-list Wc at 2 pp, in-list W vs Wc disagreement | 22/22, 14/42 | 19/20, 21/44 |
| Mean L in pp | 2.79 | 3.26 |

At 2 pp, observed exact / other within-band / outside / unknown counts were 20/8/14/22 and 13/10/21/20. Allowing either value off-list puts W in [28,50]/64 and [23,43]/64. Wc exceeds even those upper bounds because separate searches can change the result **within** the list. Shared search code and overlapping work preclude an independent truth claim.

### Post hoc check against proven zero regret

After seeing positive L on some immediate defenses, independently check every alternative to the center with GameEngine. Of 54,272 alternatives, 27,136 lost immediately to the center and 27,136 allowed a win by ply four. The latter checks excluded 5,725,696 potential counter-wins. Therefore the center has [zero minimax regret](accuracy-c11-theory.md#a-certificate-independent-of-the-reported-winrates) even if the board itself is lost.

| Certified center probes | L > 0 | L > 2 pp | L > 5 pp | Mean / max L in pp |
|---|---:|---:|---:|---:|
| Freestyle F | 18/64 | 5 | 1 | 1.01 / 42.22 |
| Standard F | 24/64 | 16 | 9 | 2.57 / 34.59 |
| T, both rules | 0/128 | 0 | 0 | 0 / 0 |

All T single-PV C references reported mate. The zeroes can reflect saturation. In C10 the recorded side made the unique immediate block on 33 Freestyle and seven Standard F boards. Every other move would allow an immediate win. L was positive on eight and one of those blocks. **Pointwise equality of consecutive loss and minimax regret is contradicted.** These controls cannot measure sensitivity to genuine positive regret.

## Evidence for the four research questions

| Question | What C11 establishes | What remains open |
|---|---|---|
| Complexity and Accuracy | Recorded exact hits and mean L differed between F and Q. Even provably optimal moves can have positive L. | Human difficulty, causal effects and both group contrasts. |
| Tactics and strategy | F and T differ in visible threats despite one survivor each. On Q the top five occupied 2–5 sectors in Freestyle and 2–4 in Standard. | Whether sectors identify distinct plans or latent defenses are harder for people. |
| Ranked distribution | The ten-rank requirement removed every synthetic F and T. Q entropy and first choice changed with budget. | Stable incremental prediction on independent boards and players. |
| Pattern interactions | A broken three defeated the initial quiet template. The crossing threats gave a finite-horizon certificate independently of the engine. | Incremental predictive value over a flexible engine baseline. These templates confound several board features. |

## Reproduction and next experiment

Private workspace `~/accuracy-c11` with mode 0700. The wrapper checks the C10 manifests and source hashes, regenerates the identity and support audits, verifies boards, checks the proofs and reanalyzes the traces. It requires the same private inputs and pinned native assets. C10 stays read-only. The first command reuses the frozen traces. The second also recomputes all new searches into a fresh private directory.

```bash
cd "$HOME/accuracy-c11"
bash reproduce.sh
bash reproduce.sh fresh
```

Python 3.14.4, NumPy 2.5.3, Node 22.22.1, i7-1165G7. Native Rapfi 0.43.02, clang++ 21.1.8, AVX512 VNNI, [C10 binary, networks and protocol](accuracy-c10.md#design-and-evidence). Cold one-thread searches with rule-specific weight confirmation, no time limit or top-up and three workers per batch. The local repository HEAD moved during the run. The pinned decoder and GameEngine hashes remained unchanged. No source-build or WASM equivalence was tested.

- Local protocol SHA-256 `5d483839d3ec5545bd02f333c8568026c7735f6a8512bf6d5a9d4dbff023e1b6` and amendment `f72747d2e0e5a801130416394d8657534b1a1dc3849902773da7d43f0a70c500`. No external timestamp. Published C10 outcomes were already known.
- The new batch comprised 2,783 searches. Signature `e749f68bb09791a86fa372654739ce81209a864b37e0b196630906a3d43303bc` covers sorted trace names, INFO lines except speed and elapsed time, and final coordinates. A second cold batch matched that signature and reproduced every per-board metric and aggregate. The wrapper also passed with the frozen traces. Timing is outside the comparison.

**Next experiment.** Resolve stable identities independently of scores, then audit support again. Identity resolution alone cannot change this snapshot's result. A separate protocol could first validate wall legality, opening ownership, candidate coverage, weight compatibility and reference stability on synthetic 19×19 wall positions. Keep any such analysis separate from C10 and [prior wall development data](p5-verification.md#freestyle-19x19). To test the human hypothesis, use separately selected participants with independent condition labels, verified decision clocks, pregame skill and matched boards. Define difficulty on disjoint unaided participants. Cross the scorer orientation with the consultation orientation, include misses and short lists, and plan power by independent participant and board blocks before testing.
