# 2026-12-21 02:27 — #658 Narrow the desktop room dock and allow collapse while waiting
## Prompt
“Đề xuất: giảm chiều ngang để  cân bằng. Cho phép collapse ngay cả khi không có người.”
## Root cause
The width filled spare space up to 640px. The toggle required a live game.
## Fix
On fix/room-dock-width, room-dock.css limits the width to 30vw within a 320–460px cap.
room.tsx allows waiting rooms to hide the whole rail. Live clocks retain their 112px strip.
Phone, opening choices and game-end behavior stay unchanged. No shared asset changes.
## Verification
npm test (4976), client Vitest (580), Chromium room-right-dock (3) on isolated SQLite.
Covered empty-room collapse, Escape, seating, play and rematch at five viewport sizes including 1873×1003.
