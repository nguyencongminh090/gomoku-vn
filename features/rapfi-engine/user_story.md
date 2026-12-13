# Rapfi engine backend — user stories
Status: **design only, not authorized to implement** (size L). Planning: [planning.md](planning.md) · [engine-integration](engine-integration.md) · [state](diagram/state.md) · [sequence](diagram/uml_diagram/sequence-engine-job.md)
Source: user task 2026-11-16 (engine at `Rapfi_V3_PTR/dev/rapfi`, reference site `GomokuBoardSite`). Step 2 of the task was cut off — see planning.

## Product scope approved 2026-12-14

| ID | Feature | Tier | Priority |
|---|---|---|---|
| #2 | Accuracy check | Normal | First |
| #1 | Post-game analysis | Pro | Architecture placeholder only |
| #3 | AI player (tracked as #407) | Pro | Architecture placeholder only |

These IDs identify product features within this plan. See [P5 access](p5-access-release.md) for access rules.

As a signed-in account holder, I can run Accuracy Check on any completed public game, including games I did not play. I can choose a [per-move time or node preset](planning.md#accuracy-check-decisions), see metrics and graphs for win rate and accuracy, and revisit the last completed result in the same browser. Guests cannot use Accuracy Check. The result is advisory and cannot affect rating, moderation or cheat detection.

For each player, I can compare [Accuracy and Difficulty-adjusted Accuracy](accuracy-check.md#two-scores-per-player) to see how accounting for decision difficulty affects the score.

Only Accuracy is up for design. Keep distinct permissions and server-controlled jobs for future features. Defer their UI, rules and implementation. Earlier hint and puzzle verification ideas are outside this roadmap.

## Decided 2026-11-16
Engine hosted on the client, server-driven, leased per game; multi-purpose service ([backend-design](backend-design.md)). Swap2 not used. Future work.

## Rules / constraints
- Server stays the single source of truth: an engine move is a proposal validated by `GameEngine.makeMove`.
- Engine supports a subset of gomoku-vn rules (see engine-integration §4): caro overline and swap2×non-freestyle gaps.
- Engine runs as an isolated process/worker with CPU and memory caps; one serialized command queue per engine instance.
- GPLv3 duties if engine binaries are shipped/served.
- Messages shown to users use codes (`i18n-and-server-message-codes`).
