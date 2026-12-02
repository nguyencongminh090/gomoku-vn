# F520 — DB compaction Tier 1: redundant index, ANALYZE, narrow history query
**Status:** ✅ DONE 2026-12-03 — on branch feature/db-compaction (not merged, not deployed)
**Area:** server/db/migrations/033*, server/db/schema.sql, server/db/connection.js, server/db/games.js
**From:** user "tối ưu Database như BigTech", 2026-12-03; features/db-compaction   **Depends:** —

## Problem
Prod backup 2026-12-01: `idx_player_games_player_id` (272 KB) duplicates the PK autoindex prefix (plan uses `sqlite_autoindex_player_games_1`); no `sqlite_stat1`; `getPlayerHistory` does `SELECT g.*` (pulls moves/walls/portals) for up to 100 rows.
## Scope
1. Migration 033 (rebuild): `player_games` -> WITHOUT ROWID (drops the duplicate index with the old table). schema.sql is the frozen version-3 baseline, so it is not edited.
2. `ANALYZE` once after migrations + `PRAGMA optimize` on shutdown (db.close path).
3. `getPlayerHistory`: checked — no caller outside its own definition and export (dead code), so left untouched.
4. Measure `player_games` WITHOUT ROWID on a copy vs plain drop; adopt only if clearly smaller and plans unchanged.
## Don't
- No change to API JSON shapes. No UUID/key changes. Do not touch `games.moves` (that is #521).
## Traps
- Table rebuilds on prod need the migration runner's FK handling (see migrations 002/005).
## Why this way
Reversible, no data-format change. Notes: db-query-plan-index-tuning, db-benchmarking-sqlite, data-schema-evolution.
## Result
Prod backup copy: player_games table+indexes 1216 KB -> 424 KB (-65 %); history plan `SEARCH pg USING PRIMARY KEY (player_id=?)`; sqlite_stat1 now exists; `PRAGMA optimize` hourly and on shutdown. Test: server/tests/db-player-games-without-rowid.test.js.
## Done when
- `EXPLAIN QUERY PLAN` of history/recent queries unchanged or better; `dbstat` before/after recorded; `npm test` green; a kept test asserts the redundant index is gone and history still returns the same rows.
