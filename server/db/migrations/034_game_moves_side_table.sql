-- F521 (expand step): binary moves live in a side table so `games` stays narrow (prod: 142 overflow pages, moves JSON =
-- 62% of the file). games.moves JSON is still written and kept for now (rollback-safe); reads prefer game_moves and
-- fall back to the JSON. games.move_count replaces SQL json_array_length(moves) so the JSON can be dropped later.
-- BLOBs are backfilled by db/moves-backfill.js at boot (needs the JS codec). Contract (stop writing/NULL the JSON) is a
-- later release.
CREATE TABLE game_moves (
  game_id TEXT NOT NULL PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  data    BLOB NOT NULL
) WITHOUT ROWID;
ALTER TABLE games ADD COLUMN move_count INTEGER;
UPDATE games SET move_count = json_array_length(moves) WHERE moves IS NOT NULL AND json_valid(moves);
