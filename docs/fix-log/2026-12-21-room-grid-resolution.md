# 2026-12-21 11:03 — Missing Room grid lines after scale changes
## Prompt
“Sửa lỗi render bàn cờ bị thiếu nét … có liên quan resolution, kích thước bàn cờ.”
## Root cause
Host CSS size can stay constant across DPR changes. Switching coordinate margins also changes SVG scale without resizing the host. Stale device-pixel rectangles can round to zero under crispEdges.
## Fix
Refit on resolution, viewport scale or margin changes. Recheck scale before incremental updates if the browser skipped notification. Remove listeners on destroy.
## Verification
Chromium, Room CSS, fixed 872×873 host, Paper 19×19. DPR 1→0.8 previously yielded 17 vertical and 16 horizontal lines. Cell→edge lost one vertical.
After fix, 20 per axis across DPR 0.8–2 with viewport changes or a state update, and after switching coordinates. Silent DPR changes can wait for the next update.
4976 Jest and 590 Vitest passed. Cache hashes OK. Original device and live Room unverified.
