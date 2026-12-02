# db-compaction — planning

See [user_story.md](user_story.md) (measurements) and [diagram](diagram/uml_diagram/moves-migration.md).

## Tiers (each its own todo once approved)
**Tier 1 — no data-format change, reversible**
- 1a. Drop `idx_player_games_player_id` (plan proves PK autoindex already covers it): -272 KB, faster `saveGame`.
- 1b. `ANALYZE` after migrations + `PRAGMA optimize` on close (no `sqlite_stat1` today).
- 1c. `getPlayerHistory`: select narrow columns (no moves/walls/portals) unless the caller needs them; check callers first. Keep `LIMIT 100`.
- 1d. `player_games` -> `WITHOUT ROWID` (removes rowid tree + autoindex). Measure beside 1a before choosing.
**Tier 2 — moves out of `games`**
- Side table `game_moves(game_id TEXT PRIMARY KEY, data BLOB) WITHOUT ROWID` keeps `games` narrow (fixes the 142 overflow pages and wide scans regardless of encoding).
- Encoding (lossless): per move 1 byte `(x,y)` index when board<=20 (<=400 cells -> 2 bytes) + colour bit explicit (do not rely on parity: Swap2 exists, data merely happens to alternate) + varint timestamp delta ms. Est. 3-5 B/move vs 57 -> ~4.6 MB saved (~40 % of file). Estimate, not tested.
- API keeps today's JSON shape: decode at the DB boundary (`db/games.js`, `tournaments.js`, `routes/games.js`); SQL users of moves need a stored `move_count` (FriendService `json_array_length`).
- Also check `tournament_pairings.moves`, `puzzle_attempts.moves` (smaller; same codec can serve).
**Tier 3 — rejected** (see user_story).

## Open questions (one answer unblocks the todos)
1. Which tiers? (recommend Tier 1 now; Tier 2 after restore rehearsal)
2. Accept losing human-readable `moves` inside the DB (needs an admin decode tool)?
3. `synchronous=NORMAL` under WAL (faster commits on the game thread; power loss may drop last commits)? Default stays FULL.
4. Prod migration window (restart drops live games) and restore rehearsal as the gate.

## Verification plan
Roundtrip property test (random + real corpus): decode(encode(m)) deep-equals m. Row-count and checksum compare after backfill. `dbstat` before/after. `EXPLAIN QUERY PLAN` + `bench-queries.js` median-of-N. Full `npm test`.

## To check before Tier 2 code
`GameEngine`/`RenjuOpening` colour rule for walls/portals variants; all readers/writers via `codegraph_explore saveGame getGameById moves`; `tools/build-sim-db.js`, `scripts/admin.js`, e2e fixtures.

## Status 2026-12-03
Owner chose Tier 1 + Tier 2. #520 done, #521 expand step done (branch feature/db-compaction). Remaining: restore rehearsal, prod deploy window, then contract (stop writing JSON, NULL/drop column) in a later release.
