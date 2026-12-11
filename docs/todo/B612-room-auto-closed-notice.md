# B612 — "Room auto-closed" shown after creating/leaving a room, and never hides

**Status:** ✅ FIXED 2026-12-11 (branch `fix/612-room-auto-closed-notice`); on prod 2026-12-11 (`5ab242e0`)

**Area:** `server/managers/RoomManager.js`, `server/socket/SocketHandler.js`, `client-v2/src/room-store.ts`
**From:** user: "Thông báo \"Phòng đã tự động đóng do quá lâu ...\" không tự biết mất … xuất hiện cả khi người dùng tạo bàn và thoát bàn"

## Problem
- Every `room_destroyed` sent `ROOM_AUTO_CLOSED`, including the last member leaving (their socket is still in the room).
- v2 `notice` had no timer: only a new create or a disconnect cleared it.

## Scope
1. `_destroyRoom(roomId, reason)`; only the idle sweep passes `'idle'`, only that emits to members.
2. v2 `notice` clears after 5 s.

## Don't
- Don't gate the rest of the teardown (socketsLeave, board, lobby delta, snapshot) on the reason.

## Traps
- `room:leave` runs `leaveRoom()` before `socket.leave()`: any `room_destroyed` listener reaches the leaver.

## Why this way
Gate at the source, not reorder `room:leave` (other teardown paths reach the same listener). Knowledge notes: none.

## Done when
- Leaving a one-person room shows nothing; an idle-closed room shows the notice for 5 s. Jest + vitest cover both.
