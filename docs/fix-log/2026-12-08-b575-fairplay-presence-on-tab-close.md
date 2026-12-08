# 2026-12-08 13:42 — B575 Fair-play misses "away" when visible room tab closes/detaches with away tab left

## Prompt
"do #575"

## Root cause
Multi-tab room presence aggregation was duplicated across `RoomHandler.onPresence`, `DisconnectHandler.handleDetach`, and `SocketHandler` disconnect. Only `RoomHandler.onPresence` forwarded presence changes to `FairPlayPresence.onPresence`, so closing or detaching the visible tab while an away tab stayed on the room flipped `roomManager` presence to `'away'` without recording the away stretch in a rated game.

## Fix
- Added `server/socket/room-presence.js` (`syncRoomPresence`) as the single helper that aggregates a user's active tabs in a room, updates `roomManager.setPresence`, calls `fairPlay.onPresence` on a change, and calls `state.broadcastRoomUpdate`.
- Wired all three callers (`RoomHandler.js` `onPresence`, `DisconnectHandler.js` `handleDetach`, `SocketHandler.js` `disconnect`) to `syncRoomPresence`. Disconnect and detach pass `skipIfEmpty: true` so the last room tab leaving still delegates exclusively to the absence path (`fairPlay.onDisconnect`) without double-counting.
- Left away rules and absence grace (#493, F572) untouched. Branch: `fix/fairplay-presence-on-tab-close` → `dev` (no `client/` edits, no `?v=` bump).

## Verification
- `server/tests/multi-tab.test.js`: rated game tests for close & detach of visible tab with away tab left (away stretch recorded once, closed when shown again), close & detach of last room tab with lobby tab open (`disconnects: 1`, `awayCount: 0`), and closing one of two active / away tabs.
- `server/tests/RoomManager.test.js`: updated `broadcastRoomUpdate` call-site inventory (33 → 31).
- Full `npm test`: 350 suites / 6,323 tests passed. Real-browser pass not run (server-only change).
