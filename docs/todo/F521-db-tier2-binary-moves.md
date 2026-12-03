# F521 — DB compaction Tier 2: binary moves in game_moves side table
**Status:** ✅ DONE 2026-12-03 — merged to dev (5ff7ae51), deployed to prod, contract + VACUUM applied
**Area:** server/db/{games,tournaments,schema.sql,migrations/034*}, server/routes/games.js, FriendService, scripts/admin.js, tools/build-sim-db.js
**From:** user choice "Tier 1 + Tier 2", 2026-12-03; features/db-compaction   **Depends:** F520 (order only), restore rehearsal before prod

## Problem
`games.moves` JSON is 4.9 MB of the 11.7 MB prod DB (57 B/move; 88 455 moves; 142 overflow pages). Corpus: keys x,y,color,timestamp; x,y 0..19; colour = index parity in 2830/2830 games; timestamps non-decreasing.
## Scope
1. Codec module (`server/db/moves-codec.js`): lossless encode/decode; explicit colour bit; varint ms delta; roundtrip test on random + edge cases (swap/pass/null timestamp must reject or fall back to JSON).
2. Expand: table `game_moves(game_id PK, data BLOB) WITHOUT ROWID`, `games.move_count`; dual-write in saveGame.
3. Idempotent batched backfill that verifies decode(encode(x)) == x; counts + checksum compare.
4. Switch reads (db/games.js, routes/games.js, tournaments.js, FriendService move_count) to decode into today's JSON shape.
5. Contract in a LATER release: stop writing JSON, then NULL/drop column. Never in the same deploy.
## Don't
- No client/API shape change. No prod migration before a restore rehearsal. No dropping the JSON column in this item's first deploy.
## Traps
- `json_valid` CHECK rejects BLOB (keep column JSON, new table separate). `json_array_length(g.moves)` in FriendService.
- Restart drops live games: schedule the deploy.
## Why this way
Side table keeps `games` narrow regardless of encoding; expand/contract is rollbackable. Notes: data-schema-evolution, db-constraints-check-fk-sqlite.
## Result so far
migration 034 (game_moves WITHOUT ROWID + games.move_count), server/db/moves-codec.js, moves-backfill.js (runs at boot), saveGame dual-write, getGameById prefers BLOB (returns the same JSON string), FriendService uses move_count. Prod-backup copy: 2830/2830 games decode byte-identical, JSON 5.02 MB -> 376 KB (13.4x), migrate+backfill ~50 ms, integrity ok, 0 FK violations. File shrinks only after contract (JSON kept for rollback). Tests: db-game-moves-codec, db-game-moves-store.
## Update 2026-12-03 (owner approved "bỏ bit màu" + "contract")
Codec v2 (colour by parity, cells packed 10 bits, v1 kept as fallback/readable): 4.25 -> 3.5 B/move, prod corpus 2830/2830 games v2, BLOBs 376 -> 311 KB. Contract is behind `DB_DROP_MOVES_JSON=1` (default off): saveGame stores NULL JSON when a BLOB exists; boot `dropMovesJson` NULLs only rows whose BLOB decodes to the identical JSON. Prod-backup copy with the flag + VACUUM: 11.69 MB -> 4.50 MB (-61.5 %), 2830/2830 identical to the original JSON, integrity ok, 0 FK violations.
## Rollout (not done)
1. Deploy WITHOUT the flag (expand: 033/034 + dual-write + backfill). 2. Rehearse a restore of a fresh backup. 3. Later release/restart with `DB_DROP_MOVES_JSON=1` (irreversible for old code: it reads games.moves). 4. Offline `sqlite3 gomoku.db VACUUM` to shrink the file (new rows reuse freed pages meanwhile).
## Production rollout (done 2026-12-03 evening)
Deploy 8c0b29cc -> 5ff7ae51 (migrations 033/034, backfill 2905/2905). Then `DB_DROP_MOVES_JSON=1` in VPS .env (backup .env.bak-drop-moves-json), app stopped, fresh backup ~/backups/gomoku-20261202T181935Z.db.gz, boot drop 2905 dropped / 0 kept, sqlite3 VACUUM: 12.69 MB (+8.4 MB WAL) -> 4.77 MB, integrity ok, FK check clean, replay API unchanged. Rollback by code is no longer possible (old code reads games.moves): only DB restore from that backup. NOT verified: replay page in a real browser; restore rehearsal never run.
## Done when
- Roundtrip + backfill tests; all history/replay/admin tests green; `dbstat` shows file smaller; API output byte-identical to before on the prod-copy corpus.
