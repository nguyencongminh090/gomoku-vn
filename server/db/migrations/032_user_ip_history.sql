-- Every IP a registered user has been seen on (users.last_ip stays the latest only).
-- One row per (user, ip); last_seen is refreshed at most hourly (see users.js addUserIpHistory),
-- seen_count counts those refreshes. Capped at 50 IPs per user in code. Deleting a user deletes the rows.
CREATE TABLE user_ip_history (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip         TEXT    NOT NULL,
  geo        TEXT,
  first_seen TEXT    NOT NULL,
  last_seen  TEXT    NOT NULL,
  seen_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, ip)
) WITHOUT ROWID;
CREATE INDEX idx_user_ip_history_ip ON user_ip_history(ip);
