-- #666: members report a public puzzle to staff (same model as club_reports, 023).
-- edited_at = the author changed the position or answers while the report was open; it stays open.
CREATE TABLE puzzle_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  puzzle_id   TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL CHECK (reason IN ('wrong_answer', 'wrong_prompt', 'duplicate', 'offensive_title', 'other')),
  note        TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  created_at  TEXT NOT NULL,
  edited_at   TEXT,
  resolved_at TEXT,
  resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (puzzle_id, reporter_id),
  CHECK (reason <> 'other' OR note <> '')
);
CREATE INDEX idx_puzzle_reports_reporter ON puzzle_reports(reporter_id, created_at);
CREATE INDEX idx_puzzle_reports_open ON puzzle_reports(puzzle_id, id) WHERE resolved_at IS NULL;
