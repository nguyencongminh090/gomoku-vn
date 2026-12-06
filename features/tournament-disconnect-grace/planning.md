# Planning
Links: [user_story](user_story.md) · [sequence](diagram/uml_diagram/sequence-disconnect-grace.md)

## Decisions (user 2026-12-06: "tham khảo phòng thường, lấy nó làm chuẩn")
1. Budget: same as room — `config.DISCONNECT_GRACE_MS`, cumulative per player per game, returning does not refill (#494).
2. Both offline: same as room (clock stays stopped; each budget counts down independently).
3. Spectators/organizer: no effect, only seated players, as in the room.
4. Budget out: the ONE deviation. Room cancels the game with no score (`reason: 'disconnect'`, noScore); a tournament
   game needs a result, so it ends as a loss for the disconnected player via `_handleTimeout` -> `_endMatch`
   (series scoring unchanged). Flag to the user before coding.
5. Server restart/drain: out of scope (tournament matches are not snapshotted).

## Sequencing
1. Extract the room grace core from `DisconnectHandler` so both paths share one budget/timer routine (consistency rule).
2. Wire `disconnecting` + reconnect in `TournamentMatchHandler`; new `tmatch:interrupted/resumed` events carrying `timerSync`.
3. Client `tournament-match.js`: stop/start local countdown, opponent banner (reuse room strings).
4. Tests: server (pause, resume, budget out → loss via `_endMatch`), jsdom, real-browser pass.
