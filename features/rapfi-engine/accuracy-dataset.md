# Accuracy Check · feasibility of the game archive

2026-12-14 · Descriptive audit for the [validation plan](accuracy-math.md#6-prospective-validation-and-rejection-criteria). No engine evaluations or human error labels.

> **Review note · Claude Opus 5.5 · 2026-12-14.** The audit itself ran no engine. Later engine runs and certificates on this pilot are in [accuracy-experiments.md](accuracy-experiments.md). Swap2 is unrecorded here, so the archive cannot test the owner's note that modern openings give about 50% practical win rates.

## Sampling frame

Use one owner-supplied snapshot, gomoku-20261212T203001Z.db.gz (12 December 2026, 20:30:01 UTC). Earlier backups overlap and must not be pooled as independent games. The compressed file was read into memory. Only the in-memory SQLite header was switched from WAL to rollback mode for standalone reading. SQLite quick_check returned ok. No live requests, saved extracts or account details were needed.

All 3,948 games rows have an end timestamp. The legacy moves column is empty throughout. Joining games.id to game_moves.game_id and using the existing [decoder](../../server/db/moves-codec.js) recovered 126,860 moves. Every decoded length matched move_count. No coordinate fell outside the recorded board or repeated within a game. These checks do not establish legal histories, correct ownership, human participation or rule fidelity.

Exclude 60 empty histories from the following counts. A move is a recorded placement, potentially a forced action. It is not automatically an eligible decision.

| Layout flags | Winning rule recorded | Games | Moves | Games ending with reason win |
|---|---|---:|---:|---:|
| Neither wall nor portal | Yes | 210 | 5,959 | 169 |
| Neither wall nor portal | No | 246 | 7,667 | 156 |
| Wall only | Yes | 1,227 | 42,214 | 948 |
| Wall only | No | 2,165 | 70,232 | 1,541 |
| Wall and portal | Yes | 8 | 167 | 4 |
| Wall and portal | No | 32 | 621 | 23 |
| Total | | 3,888 | 126,860 | 2,841 |

[Migration 029](../../server/db/migrations/029_games_winning_rule.sql) explicitly leaves historical rules unknown. Treat missingness as potentially related to calendar time. Do not impute Freestyle from a null field. Wall or portal flags alone do not describe all restrictions.

## Recommended pilot and limits

- Start with the 146 Freestyle and 63 Standard games with explicit rules, positive move count and both layout flags off. These 209 games contain 5,931 placements. Analyze the two rules separately. The only comparable Caro game supports a case study. This restricted pilot covers just 5.4% of nonempty games. Wall games dominate the archive and require separate rule validation before generalizing.
- For a future sanity check, verify terminal wins from legal prefixes. A valid immediate win proves zero regret for the winning move. It does not prove that the preceding defender could have saved the game. Sampling only winning endpoints would supply easy zero-loss examples and bias calibration. Draw a representative decision sample separately from tactical controls.
- Across nonempty games, 7,294 of 7,776 player seats have an account ID, spanning 85 distinct IDs. One ID appears in 1,101 seats. Account counts do not establish the number of independent humans. Of the proposed 209 pilot games, only 120 have both IDs. No skill, clock or bot classification is assumed.
- Among all 3,455 nonempty games with both IDs, the undirected opponent graph has 81 IDs in two connected components containing 3,451 and 4 games. Assigning every game intact to player-disjoint partitions would leave almost all games in one partition. A random game split cannot substantiate generalization to unseen players.
- For an archive-only pilot, estimate temporal transfer to later games with returning players allowed. Report overlap and group identical rule-aware positions. For a separate unseen-player test, partition IDs first, discard cross-partition games and measure retained coverage and selection bias before proceeding. If too few independent groups remain, defer that claim. Never treat 126,860 placements as independent observations.

**Evidence boundary.** The archive identifies observed choices and recorded endings. It can support sampling and paired evaluation design. It cannot by itself identify either nested regret event, search error or human difficulty. No model was fitted or validated. No production crawl is needed for this feasibility assessment.

## December 13 backup

Owner-authorized local feasibility check for [P5 protocol v1](p5-protocol.md).
Compared the December 12 snapshot above with `gomoku-20261213T203001Z.db.gz` in
read-only in-memory SQLite. Both passed quick_check. All 3,948 previous game IDs
remained with identical move blobs among 4,059 rows. No new tournament game IDs.
The 111 new games ended between 20:48 UTC December 12 and 16:04 UTC December 13.
All predate the December 14 protocol. No account details or game extracts saved.

| New 19×19 Freestyle games | Games | Placements | Board wins | Timeouts | Resignations | Agreed draws |
|---|---:|---:|---:|---:|---:|---:|
| No walls or portals | 24 | 658 | 22 | 2 | 0 | 0 |
| Walls only | 87 | 3,159 | 72 | 11 | 3 | 1 |
| Total | 111 | 3,817 | 94 | 13 | 3 | 1 |

Decoded all 111 histories with moves-codec. Counts and layout flags matched.
GameEngine accepted all placements with alternating colors and reconstructed wall
adjacency zones. Every board win matched the recorded winning color. No external
ending had a terminal board. This does not verify external causes or opening actors.
No exact ordered color and coordinate histories with identical serialized layouts
repeated within the additions or matched previous 19×19 Freestyle games. This check
does not establish novelty of prefixes or symmetry classes.

Of 11 distinct recorded account IDs, 10 appeared in the earlier snapshot. Every new
game involved a returning account. Both seats had IDs in 102 games. The 24 plain
games involved just four IDs, three returning. Human participation remains unverified.

**Zero primary games.** All additions predate the prospective period and fall outside
15×15. The audit itself used no Rapfi searches or fitting. Both layouts subsequently
entered the [19×19 development run](p5-verification.md#freestyle-19x19).
Keep all 111 games out of independent samples.
