# db-compaction — user story

Owner request (2026-12-03): make the DB compact and fast "like Big Tech" (schema, architecture, binary data).
Status: DESIGN ONLY. Nothing here is authorised to build until `planning.md` open questions are answered.

## Measured baseline (prod backup 2026-12-01T20:30Z, read-only copy, deleted after use)
| Fact | Value |
|---|---|
| File | 11.7 MB (2853 pages x 4 KB), 20 GB disk, 2 GB RAM, 1 writer |
| `games` | 2830 rows, 7.3 MB = 62 % of file; 142 overflow pages |
| `games.moves` JSON | 4.9 MB (88 455 moves, ~57 B/move); walls 111 KB; portals 8 KB |
| `player_games` | table 428 KB + autoindex 516 KB + `idx_player_games_player_id` 272 KB |
| Moves corpus | keys only x,y,color,timestamp; x,y in 0..19, board_size 15..20; colour = move-index parity in 2830/2830 games; timestamp present and non-decreasing in all |
| Stats | no `sqlite_stat1` (never ANALYZEd) |
| Plans (real SQL) | `getPlayerHistory`: covering PK autoindex + `TEMP B-TREE` sort, `SELECT g.*` pulls wide rows; `getRecentGames`: covering `idx_games_ended_at`, OFFSET |

## Goals
1. Smaller file, backups, page-cache footprint; fewer pages touched per request.
2. No change to any API/client JSON shape (replay, history, admin, tournaments).
3. Every step reversible or expand/contract; real prod data never lost.

## Hard constraints
- CLAUDE.md rules 1, 3, 9; `data-schema-evolution` (expand, migrate, contract).
- A prod restart drops live games; restore was never rehearsed -> restore rehearsal gates any `games` rebuild on prod.
- UUID TEXT ids are shared with avatar files, URLs, JWT, sessions (rule 9). Not touched.

## Rejected (with reason)
- UUID -> integer keys: breaks `<uuid>.webp` files, `/api/profile/avatar/<id>` URLs, JWT sub, sessions; huge blast radius for ~1 MB gain at this size.
- Sharding / replication / Postgres: 11 MB single-writer DB; no problem to solve (see `data-storage-selection`).
- `mmap_size`: already benchmarked no faster (connection.js comment).
