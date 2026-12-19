# C11 · What would a larger hit ratio establish?

17 December 2026 · [Protocol, eligibility and results](accuracy-c11.md) · [C10 definitions](accuracy-c10-theory.md)

## Two questions with a common target

Fix one rule and one binary event. Let G denote the provisionally selected side and U an unlabeled comparison side. F is the immediate forced block proxy and Q the quiet proxy. These are properties of the board before the decision. Their ordering by human difficulty remains unknown.

For context x let μ(g,d,x) average the event first over sampled decisions within a game for a mover, then equally over that mover's games and finally equally over movers. Use the same contexts in all four cells. Let X be the intersection of their supports and use w(x) = 1/|X|. This targets a uniform mixture of retained contexts. With X nonempty define

    t(g,d) = Σₓ w(x) μ(g,d,x)
    R(d)   = t(G,d) / t(U,d)
    R(all) = [t(G,F) + t(G,Q)] / [t(U,F) + t(U,Q)]
    θ      = ln R(Q) − ln R(F).

R(all) uses equal mass on the two proxies before division. It is a weighted mean of R(F) and R(Q) with weights proportional to the U rates. A positive overall excess asks whether R(all) > 1. A positive interaction asks whether t(G,Q)t(U,F) > t(G,F)t(U,Q) when all rates are positive. Either can hold alone. In F,Q order, U = (.8,.2) with G = (.96,.21) gives overall excess and a negative interaction. G = (.4,.15) gives an overall deficit and a positive interaction. The design checks overall excess first.

Count every eligible miss in the denominator and give it zero weight in the hit total. W includes M when the same ten ranks supply both. The disjoint observed categories are M, W without M, and outside W. Do not add two credits for an exact hit. For consecutive loss use the weighted difference of means in pp, with the sign reversed for Accuracy.

### Missing observations and missing support

With weights fixed, let ℓ be the sum of the weights of known hits and u equal ℓ plus the weight of missing outcomes within each standardized cell. Assigning zero or one to each missing outcome proves the extremes. For positive endpoints the extreme interactions are

    θmin = ln [ℓ(G,Q) ℓ(U,F) / (u(U,Q) u(G,F))]
    θmax = ln [u(G,Q) u(U,F) / (ℓ(U,Q) ℓ(G,F))].

Monotonicity gives both bounds. Opposite assignments in the four disjoint cells attain them for an individual event without cross-row restrictions. For loss in [0,100] allow 100 pp per unit of missing weight. A possible zero in a log argument requires reporting the boundary or abstaining from finite inference. No smoothing constant supplies evidence.

If a group has **no observations**, its empirical mean has denominator zero. Here X is empty and even w is undefined. No missing-outcome interval repairs that. Even fixing hypothetical positive U rates externally leaves the interaction unrestricted. For any real target θ choose t(G,F) = c and t(G,Q) = c exp(θ)t(U,Q)/t(U,F), with c small enough that both are in (0,1]. All such choices agree on the observed U data.

## Label errors, intermittent use and the reference

Within a fixed context and proxy, assume a common unaided rate p > 0 and consulted rate q. Suppose the fraction of decisions actually using assistance is a in G and b in U. Then

    t(G) = p + a(q−p)       t(U) = p + b(q−p)
    R    = 1 + (a−b)(q/p−1) / [1 + b(q/p−1)].

This follows by conditioning on use. Fraction a can itself be a product of a fraction of users who ever consult and their conditional frequency, both under the analysis weights. The same applies to b. This simple model requires exchangeable baseline and consulted policies. Residual skill differences, selection on agreement and context-dependent choices can break it. Apply the mixture within context before standardizing.

For fixed a > b the derivative with respect to q/p is (a−b)/[1+b(q/p−1)]² when the denominator is positive. Changing a or b between strata can reverse the ordering. Take (p,q) = (.8,.96) on F and (.2,.8) on Q. With b = 0, a = .5 on F and .01 on Q, the true ratios are 1.2 and 4 while the group ratios are 1.10 and 1.03. Equal use fractions give R = 1 even if q greatly exceeds p. With no assistance, differences in skill or selection alone can produce unequal observed rates. Deleting one label checks dependence on that choice, without identifying a, b, p or q.

**A counterexample using the experiment.** Let two artificial policies always take Rapfi's single-PV first move. One uses the scorer's orientation and one uses a quarter-turn with coordinates transported back. Score both against the original orientation. If the probability of a switch is s(d), their exact rates are 1 and 1−s(d). The resulting log interaction is

    θengine = ln(1−s(F)) − ln(1−s(Q)).

Both policies consult on every decision. A positive interaction can arise entirely from the reference convention. For any fixed third choice, the change in its hit indicator in absolute value is bounded by the switch indicator, since agreement of the references forces agreement of the indicators. The converse fails if that choice hits neither. This construction, added after the first Freestyle results, is a diagnostic of the measurement.

## Paired engine test

A unit is one independently proposed and accepted triplet of boards. Deterministic rejection on board properties conditions the proposal distribution. For a fresh independent proposal stream, successive accepted triplets have this same conditional law. The seeded run approximates that design. The check for duplicate roots found none and removed none. Within a triplet the boards, orientations and searches are dependent.

Write S_Q and S_F for the two binary rotation switches. Denote the probabilities of (1,0) and (0,1) by π₊ and π₋. The marginal difference Δ = E[S_Q−S_F] equals π₊−π₋ because concordant pairs cancel. Under H₀ of Δ ≤ 0 and positive discordance probability, the conditional positive sign probability π₊/(π₊+π₋) is at most ½. Conditioning on m discordant pairs therefore makes the upper tail of b positive signs largest at ½. To see monotonicity, generate each sign by testing a uniform draw against its probability. Increasing that probability cannot decrease the count.

    p_one_sided = 2^(−m) sum_{j=b}^m binom(m,j).

For m = 0 use p = 1. This exact conditional calculation requires independent identically distributed triplets. It assigns no probability model to the accounts. Freestyle is the only primary test.

For a conservative simultaneous range, X = S_Q−S_F lies in [−1,1]. The second derivative of ln E exp(tX) is the variance under weights proportional to exp(tX), at most 1 because X² ≤ 1. Integrate twice at zero to bound ln E exp(t(X−Δ)) by t²/2. Independence and Markov's inequality give an upper tail at distance h of at most exp(−nh²/2) by setting t = h. Apply the same argument to −X. Summing over two tails and two rules gives h = √[2 ln(4/.05)/n] for at least 95% simultaneous coverage under this generator. Clip to [−1,1]. Neither precision nor effect size transfers to naturally occurring games.

## A certificate independent of the reported winrates

Use the [undiscounted board utility](accuracy-math.md#1-what-did-the-move-give-up) win 1, draw ½, loss 0. If every action other than z loses against a forced response, then every alternative has value 0. Since the value of z is at least 0, the maximum equals its value. The minimax regret of z is **exactly zero**, even if z also loses. This proof establishes neither a draw nor uniqueness of the optimal move.

In the synthetic immediate and latent cases, z is the center. The separate rules checker verifies that each other move fails to win and that White can play the center. White either wins there or leaves at least two distinct immediate completions and no immediate Black counter-win. A Black reply can occupy at most one completion. The other remains legal under the tested rules, including exact five in Standard. Thus every alternative loses by ply four. This gives a one-sided test of the interpretation of consecutive loss. A positive L on z contradicts pointwise equality to minimax regret. A zero L on z supplies no evidence about the ability to detect positive regret.
