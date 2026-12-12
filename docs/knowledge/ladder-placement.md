# Placement on the ranked ladder

Decision (2026-12-12). Keep every rated player from game one. Order settled players first,
then placement (RatingService RD > 110), each by raw rating descending then user ID ascending.
Rank is the position in this combined list. Placement earns no podium or tier frame.
A change of group can move a player many places. Across that boundary show placement status,
never a misleading rating gap. Undo by removing the partition. No rating writes or migration.

## Evidence

Read-only exports/vncaro-sim.db, built by tools/build-sim-db.js. One main category per user,
RD synthesized as max(60, 55 + 295 exp(-games/8)). This is a sensitivity check, not live prevalence.
Top 100 RD uses nearest sample at round(p × (n−1)). Top 20 means games >= 1 in the old order.

| Rule | Rated | <30 in 20 | RD min / Q1 / median / Q3 / max | RD >110 in sample | Settled |
|---|---:|---:|---|---:|---:|
| Freestyle | 1306 | 1 | 60 / 60 / 60 / 60 / 194.35 | 4/100 | 465 |
| Caro | 62 | 7 | 60 / 60 / 177.97 / 284.75 / 315.34 | 37/62 | 25 |
| Standard, Renju | 0 each | — | — | — | — |

Changed top-20 positions / players displaced / under 30 remaining, Freestyle then Caro.
- A. Rating − 0.5 RD gives 0/0/1 and 5/2/7. Visible and reversible, but requires a score
  sort or expression index. A hot streak can still win medals.
- B. RD gate gives 0/0/1 and 4/3/6. Three high-RD Caro players leave the top 20.
  A 30-game gate would leave just 17 settled in Caro. The sample's RD gate clears at 14 games.
- C. Separate rising board at the same gate has B's main top 20, but splits 841 and 37
  players into a second search/rank space. Reversible, two indexed filters, less discoverable.
- D. No stored rank changes without replay. Proxy only, subtract half the positive
  gains in each player's first 30 recorded history rows (by ID, missing = zero), keeping
  losses fixed. This gives 15/6/0 and 17/5/10. The rating index works and all remain visible,
  but history is incomplete and changing updates affects opponents too. Hard to reverse.

RatingService.glicko2 from 1200/350/0.06 against fixed 1500/80 after ten wins gives 1892/140.
B blocks that streak. The partition changes 1231/1306 and 46/62 positions overall. It cannot prevent abuse after RD settles. Check small scopes, ties,
zero games, search and page boundaries. Profile, lobby and list must agree.
SQLite EXPLAIN on the simulation uses idx_ratings_category_rating and sorts ties. Partition
the ordered IDs linearly, hydrate only visible rows. Bound weekly aggregate caching to one
entry per category. See db-query-plan-index-tuning.md and SKILLS_TREE hit
knowledge/software-architecture/items/data-inprocess-read-cache.md (no Glicko-specific hit).

Verification on the read-only simulation found zero list vs getUserRanking mismatches across
1,368 rated entries. Local Freestyle rankingPage median over 11 runs (50 rows) was 15.2 ms
recomputing weekly deltas and 1.7 ms reusing them. This excludes HTTP, clubs and rendering.
