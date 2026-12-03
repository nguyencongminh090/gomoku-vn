# F525 — Graceful drain on deploy (no dropped games on restart)
**Status:** DEPLOYED to prod 2026-12-03 (1305e7ef), GRACEFUL_DRAIN=1 enabled in VPS `.env` 2026-12-03 (backup `.env.bak-pre-graceful-drain`); first drain restart not yet observed
**Area:** server/socket/drain.js, server/managers/room-snapshot.js, server/index.js, client/js/socket-client.js (banner), ops/vps/update-gomoku.sh
**From:** BigTech summary 2026-12-03; design in features/graceful-drain   **Depends:** —

## Problem
Restart drops every in-memory room/game; deploys must wait for an empty evening.
## Scope
Decisions + sequence: features/graceful-drain/planning.md (owner answered 2026-12-03).
1. Flag `GRACEFUL_DRAIN=1` (default off). SIGTERM: stop clocks, write `room-snapshot.json` (next to DB) sync,
   emit `server:restarting` (+ legacy `server:shutdown`), disconnect without grace/absence/outage drops.
2. Boot: read+delete file (TTL 120 s), rebuild ongoing-game rooms (same gameId, full engine, `_moveAcks`),
   clocks from saved remaining, 30 s rejoin window then the normal disconnect path.
3. Client: room banner on `server:restarting`, cleared on `room:joined`.
Out: waiting/ready/rematch rooms, tournament matches (TournamentMatchHandler), lobby state.
## Don't
- Don't start before the open questions are answered; no change to move/ack semantics.
## Traps
- Clock files (TimerManager untouched; startTimerForGame gets a restore arg — /diag couplings unchanged): `.claude/rules/diagnostic-page-sync.md`; client edits need cache-bust; timers must be re-armed from `deadline`.
- Old code writes, new code reads the snapshot: changing a GameEngine/room field's meaning or shape → bump
  `room-snapshot.js` VERSION (old file then ignored) or adapt `decodeEngine`. New fields are safe.
- With the flag on, a player absent > 30 s after a deploy enters rated absence (abandon loss possible).
## Why this way
Standard drain/snapshot pattern; rejected: external state store (Redis) as overkill for one node.
## Done when
- Restart mid-game keeps the game; backend tests + jsdom + real-browser pass.
  Done: graceful-drain.test.js (21), socket-client-quiet-banner (+2); isolated server pass (2 guests, SIGTERM
  after 2 moves): banner shown, old exit 0.3 s, both pages resynced 4.0 s after kill, move 3 accepted.
