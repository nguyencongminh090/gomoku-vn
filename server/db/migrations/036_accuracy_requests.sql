-- #645: members ask for an Accuracy Check, the owner runs it (features/rapfi-engine/accuracy-requests.md).
-- game_id points at games or tournament_games (source), so it has no foreign key. replay_id pins the exact history.
CREATE TABLE accuracy_checks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id    TEXT NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('game', 'tournament')),
  replay_id  TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'declined')),
  result     TEXT CHECK (result IS NULL OR json_valid(result)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (game_id, source, replay_id),
  CHECK (status <> 'done' OR result IS NOT NULL)
);
CREATE INDEX idx_accuracy_checks_pending ON accuracy_checks(id) WHERE status = 'pending';
CREATE TABLE accuracy_requests (
  check_id   INTEGER NOT NULL REFERENCES accuracy_checks(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (check_id, user_id)
) WITHOUT ROWID;
CREATE INDEX idx_accuracy_requests_user ON accuracy_requests(user_id);
