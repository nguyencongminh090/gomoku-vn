# Planning: graceful drain
## Owner answers (2026-12-03)
1. Snapshot: JSON file next to the DB (`room-snapshot.json`, tmp + rename), read once at boot then deleted; ignored if older than 120 s.
2. Scope: rooms with an ongoing game only (players + spectators). Waiting / ready / rematch rooms close as before (ROOM_GONE). Tournament matches (TournamentMatchHandler, not rooms) are out of scope.
3. Clock: frozen at SIGTERM; at boot deadline = now + saved remaining. Nobody loses time to the deploy itself.
4. Rollout: env `GRACEFUL_DRAIN=1` (default off), test on dev.play3cr.win first. Target gap <= 15 s. Banner: "Máy chủ đang cập nhật — ván đấu sẽ tiếp tục sau vài giây."

## Sequence
Diagram: [diagram/uml_diagram/sequence.md](diagram/uml_diagram/sequence.md). Notes: snapshot is written before anything async (pm2 SIGKILLs after ~1.6 s); clocks restart with the timer's own slot ids (placeholders during an opening); after the 30 s rejoin window (`DRAIN_REJOIN_MS`) a seated player without a socket enters the normal disconnect path (rated: absence, casual: grace).
Old PWAs: same reconnect + room:joined path, no banner.
