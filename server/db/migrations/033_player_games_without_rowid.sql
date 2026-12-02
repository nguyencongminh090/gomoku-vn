-- rebuild
-- F520: player_games -> WITHOUT ROWID. The PRIMARY KEY (player_id, game_id) was a separate autoindex beside the rowid
-- table, and idx_player_games_player_id duplicated its prefix (the plan already used the autoindex). Measured on the
-- 2026-12-01 prod backup: table+indexes 1216 KB -> 424 KB; history plan stays SEARCH ... USING PRIMARY KEY (player_id=?).
-- Then ANALYZE once so the planner has sqlite_stat1 (there was none); PRAGMA optimize keeps it fresh (connection.js).
CREATE TABLE player_games_new (
  player_id  TEXT NOT NULL REFERENCES users(id),
  game_id    TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  PRIMARY KEY (player_id, game_id)
) WITHOUT ROWID;
INSERT INTO player_games_new (player_id, game_id) SELECT player_id, game_id FROM player_games;
DROP TABLE player_games;
ALTER TABLE player_games_new RENAME TO player_games;
ANALYZE;
