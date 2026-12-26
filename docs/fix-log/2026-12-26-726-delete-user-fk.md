# 2026-12-26 12:58 — #726 admin delete-user failed on foreign keys
## Prompt
"do #726"
## Root cause
`handleDeleteUser` cleared only `games` and `player_games` before `DELETE FROM users`, while the schema grew many
more references without cascade. Several are NOT NULL and are other people's history.
## Fix
New `server/db/delete-user.js`: the users row stays as a tombstone (`deleted_<hex>`, "Đã xoá", password, OAuth and
profile wiped). Personal rows removed (incl. sessions, DMs both ways, club messages, unapproved puzzles, avatar).
Kept: opponents' rating_history, elo_swaps, approved puzzles, tournament entries, club events/log. Owned clubs go to
the oldest officer, else member; with no other member the club is deleted. Game seats nulled as before.
`user-search` skips tombstones and its index stamp counts them, so a running server rebuilds after a CLI delete.
Id columns without a foreign key (game_reports, admin_edges, news.author_id) are kept on purpose. admin.log records the id only. Branch `fix/726-delete-user-fk` off dev.
## Verification
`server/tests/admin-delete-user.test.js` fails for a new users(id) reference with no policy. CLI run on a temp DB
deleted a rated account. Full jest 219 suites / 5049, typecheck, cache-bust OK. Not run on the VPS; sessions are read from
the DB, but a socket already open keeps acting as the user: the CLI says to restart if they were online.
