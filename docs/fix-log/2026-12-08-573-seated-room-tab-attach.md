# 2026-12-08 12:24 — #573 Challenge onSeated omits room attach/control on room.html tabs

## Prompt
Follow-up check on #573 review fix 5: when `ChallengeService.onSeated` picks an existing `room.html` socket, presence immediately flips to `away` and a previously detached tab fails `gameControl.canAct`.

## Root cause
`attachments.opensRooms` includes `page === 'room'`, and `room-socket.js` renders `room:joined` in-place (no reload, no `room:join`). `SocketHandler.onSeated` emitted `room:joined` without calling `attachments.attachRoom` or `gameControl.ensureController`, so `isInRoom(s, roomId)` stayed false when `room:presence` arrived and `atRoom` stayed false on previously detached sockets.

## Fix
- `server/socket/attachments.js`: added `isRoomPage(socket)` (`page === 'room'`).
- `server/socket/SocketHandler.js` (`onSeated`): when `attachments.isRoomPage(s)` is true, call `attachments.attachRoom(s, room.roomId)` and `gameControl.ensureController(...)` and emit `room:control` after `room:joined`.

## Verification
- `server/tests/multi-tab.test.js`: seated challenge landing on a previously detached `room.html` tab attaches it, emits `room:control { controlling: true }`, keeps presence `active` on `room:presence`, and allows `game:move`.
- Full `npm test`: 350 suites / 6,318 tests passed. Real-browser pass not re-run (server-only change).
