# 2026-12-13 10:13 — Untracked board grid after room size change
## Prompt
“Sửa lỗi bàn cờ bị đậm nét, không đều.”
## Root cause
The room can mount at 17×17 before receiving 19×19. setState changed the viewBox but reused the old cell pitch and SVG width. The unchanged container did not trigger ResizeObserver. Chromium then rounded interior lines to different widths, sometimes zero.
## Fix
Refit a previously sized board when its cell count changes. Ordinary moves keep their incremental render.
## Verification
Three regression cases failed before and passed after (58 grid tests). Chromium screenshot scans of 17→19 at DPR 1, 1.25, 1.5 and 2 found 17 equal interior lines on both axes after the fix. Cache hashes verified. Local renderer only, live room unverified.
## 2026-12-13 10:34 — Measurements and deployment
In client-v2/src/shared/js/board.js (20eda8f4), BoardRenderer.setState calls resize() after applying a changed board size if the SVG was already sized. At DPR 1, the 17→19 transition previously stretched 19 lines across an 898 px SVG using a stale 48 px pitch. Chromium showed only 17 lines per axis. Refitting gave a 910 px SVG with a 44 px pitch and all 19 lines visible (17 at 1 px, two borders at 2 px).
All 4,711 Jest tests passed. Production served e02f75b0 via X-V2-Build. Readiness, guest login and WebSocket checks passed. Pixel measurements were local.
