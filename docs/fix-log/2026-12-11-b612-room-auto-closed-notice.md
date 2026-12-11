# 2026-12-11 10:09 — B612 false "room auto-closed" notice that never hid

**Prompt:** "Thông báo \"Phòng đã tự động đóng do quá lâu ...\" không tự biết mất … xuất hiện cả khi người dùng tạo bàn và thoát bàn."

**Root cause:** `SocketHandler` labelled every `room_destroyed` as idle auto-close. `room:leave` calls
`roomManager.leaveRoom()` before `socket.leave()`, so a lone leaver received it ("create then leave"; create and
join themselves destroy no room). v2 `notice` had no timer.

**Fix:** `_destroyRoom(roomId, reason)`, `_idleCleanup` passes `'idle'`; the listener emits only then (also drops
the extra message after `closeMatchRoom`). `room-store.ts`: `notice` clears after 5 s. v1 untouched.
Branch `fix/612-room-auto-closed-notice` off dev. No `client/` edit, no `?v=` bump.

**Verification:** tests in SocketHandler/RoomManager (jest) and room-store (vitest), red before the fix.
`npm test`, client-v2 `npm test` + typecheck pass. Not done: real-browser pass, deploy.
