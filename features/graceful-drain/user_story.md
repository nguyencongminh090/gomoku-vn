# Graceful drain on deploy
Actors: player in a live game, spectator, operator (owner deploying).
- As a player, a deploy must not end my game: I see a short "server restarting" banner and the game resumes.
- As the operator, I can deploy at any hour.
Hard constraints: single node; SQLite; move/ack/moveCount semantics unchanged; clocks resume from `deadline`; installed old PWAs must still work.
See [planning](planning.md) and todo F525.
