# C10 · What can a complexity measurement identify?

17 December 2026 · [Experiment and evidence table](accuracy-c10.md) · [Original questions](accuracy-complexity.md)

Consider ordinary alternating placements on a square board without walls, portals or forbidden moves. Freestyle accepts a run of at least five. Standard requires a run of exactly five on at least one axis. All descriptors use the position before the decision. A reported mover winrate in [0,100] is an engine estimate in percentage points (pp). Neither its calibration nor a probability of choosing that move is assumed.

## 1. Information in a ranked list

Sort K distinct candidates by descending reported value, breaking ties by earlier emission. Write gⱼ = v₁ − vⱼ, so 0 = g₁ ≤ … ≤ gₖ ≤ 100. For T > 0 in pp define

    wⱼ = exp(−gⱼ/T),  Z = Σwⱼ,  pⱼ = wⱼ/Z,
    H = −Σpⱼ log₂ pⱼ = log₂ Z + Σpⱼgⱼ/(T ln 2),
    D = 2ᴴ,  Nε = Σ1{gⱼ ≤ ε},   ε ≥ 0.

The equality follows by substitution. All four summaries (second gap, H, D, N) survive additive shifts and permutations of the input list. Joint positive rescaling of values, T and ε preserves H, D and N and rescales gaps. Replacing identical board evaluations by values rounded at a different precision need not preserve ties. The designated first move need not survive permutation of tied emissions.

- **Count.** 1 ≤ Nε ≤ K, nondecreasing in ε. Nε ≥ 2 iff g₂ ≤ ε. If g₂ > ε, there is no remaining count variation. Otherwise the same g₂ can give 2 through K when ε < 100 and K ≥ 3. With ε = 2, gaps (0,1,2) and (0,1,90) suffice. At the cutoff arbitrarily small perturbations can change the count. If every value changes by at most δ on the same candidates, each sorted value changes by at most δ (count entries above each threshold), so gaps move by at most 2δ. Only gaps within 2δ of ε can flip membership by rank.
- **Entropy.** Each summand is nonnegative. Jensen's inequality gives H ≤ log₂ Σpⱼ/pⱼ = log₂ K with equality exactly for uniform weights. Hence 1 ≤ D ≤ K. For finite T and K > 1 the lower inequality is strict. As T tends to zero only the m tied best retain weight, so H tends to log₂ m. As T grows without bound H tends to log₂ K. Differentiating the finite sums gives dH/dT = Varₚ(g)/(T³ ln 2). D is invertible in H and supplies no further information. Neither distinguishes flat wins from flat losses.
- **Information beyond second place.** At K = 2 the [derivative in the handoff](accuracy-research-handoff.md) establishes equivalence with g₂ for fixed T. At K = 3, T = 5, gaps (0,10,10) and (0,10,80) give H = 0.960218 and 0.527068 bits with identical g₂ and N₂ = 1. Conversely changing one nonfirst gap has derivative ∂H/∂gⱼ = pⱼ(Eₚg − gⱼ)/(T² ln 2), by differentiating Z and the weighted mean. With gaps (0,0,5), slightly increasing the second gap **increases** H. Binary monotonicity does not extend to every coordinate. Given all gaps and T, both H and N are deterministic. A regression gain over all gaps could reflect the functional form or regularization.
- **Truncation.** Suppose K < J and the unseen J−K options really are no better than rank K. For omitted mass u under the J-way weights, summing their maximum weights gives

      u ≤ (J−K)wₖ / (Zₖ + (J−K)wₖ).
      H(J) = h₂(u) + (1−u)Hₖ + u H_tail.

  Here H(J) denotes entropy on all J options, h₂ is binary entropy, and the tail is renormalized separately. Split each log into group mass and conditional mass to prove the identity. Thus H(J) − Hₖ ≤ h₂(u) + u log₂(J−K). Appending the next smallest weight with new mass t ≤ 1/(K+1) increases entropy by h₂(t) − tHₖ ≥ t log₂(1/t) − t log₂ K > 0. Iterate for a longer tail. Normalized entropy H/log₂ K need not increase (append an extremely poor third option to two equal ones). If gₖ > ε, Nε is exact under the ordering assumption. Otherwise all omitted options could be within ε. Candidate pruning can violate that assumption. These results apply unconditionally only to nested prefixes of the same sorted list. A missing PV is no certificate about legal alternatives.

## 2. Tactical pressure, interactions and spatial diversity

For each color keep uncontested length-five windows with three or four stones. In Standard discard a window with a same-color stone immediately outside either end. Write L for its one or two empty cells. A singleton identifies a winning square. Deduplicate by square, since an intersection can complete multiple lines. These windows distinguish neither all named patterns nor longer forcing sequences. The use of dependencies between threats follows the motivation of [Allis, van den Herik and Huntjens on threat-space search](https://www.mimuw.edu.pl/~awojna/SID/referaty/Go-Moku.pdf). The following finite-horizon test is derived here.

For U legal placements define S as moves after which the opponent cannot force a win by ply four, counting the current move as ply one. Include immediate mover wins. For each remaining move z, check the following.

1. Any opponent singleton other than z wins at ply two. Otherwise the opponent has no immediate win.
2. For each opponent two-hole window connect its two holes, merging duplicate edges. After z, remove that vertex and its incident edges. Playing x at ply two creates exactly the distinct winning sites adjacent to x in this graph. Indeed every new winning line must use x, or it would already have been available. The outer-stone exclusion ensures exact length in Standard.
3. Recompute the mover's winning sites after z, including any new fours and excluding Standard extensions. A counter-win outside x wins at ply three. Otherwise x forces a win by ply four iff it has at least two remaining neighbors. At most one can be occupied by the defender. With a single site the defender can block it, and adding a defending stone cannot create a new opponent completion. Zero sites also fails to force a win. A filled board ends play.

Thus the surviving fraction |S|/|U| lies in [0,1]. It cannot increase if the exact horizon is extended, since an earlier forced win remains within the longer deadline. Surviving four plies gives no assurance of a draw. Immediate-win counts lie in [0,|U|]. Two immediate wins with no counter-win leave S empty. One immediate threat can still leave S empty after the only block. Conversely the [counterattack control](accuracy-c10.md#legal-controls) has five extra saves against two potential forks.

For m windows of one color, count unordered pairs with intersecting L. The count lies in [0,m(m−1)/2] by inclusion in all pairs. For opposite colors count cells in the intersection of the two unions of holes, in [0,|U|]. Raw counts per class lie between zero and the number of board windows, 2n(n−4)+2(n−4)² on an n×n board, n ≥ 5, by enumerating horizontal, vertical and diagonal starts. Shared holes can mean a single block suffices. Intersections of three-stone windows can also enable a fork. No monotone interpretation follows from a high pair count.

For each of the first five moves assign each zero-based coordinate x to floor(3(x+½)/n). Count occupied sectors in the resulting 3×3 grid, first for all five and then for the m within 5 pp of first. The latter lies between 1 and min(m,9) by counting nonempty groups. Holding m fixed removes the trivial ceiling effect. A single threat across a sector boundary can look diverse, and crossing plans in one sector can look identical. All board descriptors above are invariant under square symmetries for transported candidate sets, since lines, adjacency and intersections are preserved and the centered grid permutes sectors. Rerunning a search can change the sets. The proxy does not identify long-term strategic plans or statistical independence from tactics.

## 3. What would a predictive improvement prove?

Let Y be one specified binary outcome, X the baseline features and H a new descriptor. Define p = E[Y|X], s = E[Y|X,H]. The **population** reduction in optimal mean Brier loss is

    E[(Y−p)² − (Y−s)²] = E[(s−p)²] ≥ 0.

Expand Y−p = (Y−s)+(s−p). The cross term vanishes conditional on X,H. Equality means s = p almost surely. For binary Y this is conditional independence. With natural-log loss, conditioning gives the expected Bernoulli divergence E[s ln(s/p)+(1−s) ln((1−s)/(1−p))], nonnegative by ln x ≤ x−1 with the usual boundary limits. See also [Gneiting and Raftery on proper scores](https://sites.stat.washington.edu/raftery/Research/PDF/Gneiting2007jasa.pdf). Fitted ridge models can lose predictive accuracy, and an improvement over one baseline does not estimate the optimal gain. MAE targets a median, while least squares targets a mean. For loss L and Accuracy A = 100−L the conditional means reverse direction and absolute errors agree under the same transformation. Exact agreement need not move with either.

**Missing outcomes.** If h hits are observed with m unknown among n, the full rate is in [h/n,(h+m)/n] by assigning all missing values zero or one. For score contrasts with fixed predictions a (augmented) and b (baseline), the Brier difference is (a−b)(a+b−2Y). Use the smaller and larger evaluations at Y = 0,1 for each missing row, then average together with observed differences. These bounds are sharp for unconstrained missing binary outcomes at fixed fits. They do not repair missing predictors, training selection or a change of reference.

**Hard hits.** In a prespecified hard/easy stratum d let p_d be the unaided hit probability and q_d the assisted probability. Test the interaction

    θ = ln q_h − ln p_h − ln q_e + ln p_e.

For positive probabilities θ > 0 iff a hard hit has the larger likelihood ratio. For an illustrative intermittent policy q_d = (1−α_d)p_d + α_d r_d where r_d is hit probability when consulting. Then q_d/p_d = 1 + α_d(r_d/p_d − 1). Lower p_h guarantees a larger ratio only under additional conditions, for example common positive α and common positive r. If assistance never occurs on hard decisions the ordering may reverse. With only an unlabeled hit rate t in (0,1), a 50:50 mixture of p = t−δ and q = t+δ gives the same t for any sufficiently small positive or negative δ. Even the sign is unidentified. For M and W on the same evidence use disjoint categories M, W without M, and outside. Account for misses and within-game dependence as in the [likelihood derivation](accuracy-complexity.md#when-does-a-hard-position-hit-carry-more-evidence).

For planning only, independent binomial cells of sizes nⱼ and hit probabilities πⱼ would give approximate variance Σ(1−πⱼ)/(nⱼπⱼ) for the log contrast, by applying derivative 1/πⱼ to the variance πⱼ(1−πⱼ)/nⱼ of each proportion. Repeated players and shared positions require covariance terms. No finite enrollment target follows from this archive without cell rates, a target effect, dependence and a missingness model.
