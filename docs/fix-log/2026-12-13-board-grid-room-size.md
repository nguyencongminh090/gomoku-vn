# 2026-12-13 10:13 — Untracked board grid after room size change
## Prompt
“Sửa lỗi bàn cờ bị đậm nét, không đều.”
## Root cause
The room can mount at 17×17 before receiving 19×19. setState changed the viewBox but reused the old cell pitch and SVG width. The unchanged container did not trigger ResizeObserver. Chromium then rounded interior lines to different widths, sometimes zero.
## Fix
Refit a previously sized board when its cell count changes. Ordinary moves keep their incremental render.
## Verification
Three regression cases failed before and passed after (58 grid tests). Chromium screenshot scans of 17→19 at DPR 1, 1.25, 1.5 and 2 found 17 equal interior lines on both axes after the fix. Cache hashes verified. Local renderer only, live room unverified.
