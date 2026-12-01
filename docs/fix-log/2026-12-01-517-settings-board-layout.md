# 2026-12-01 — #517 Settings › Bàn cờ layout: swatches vs live preview
## Prompt
User screenshot (Zen light, desktop): "fix UI for setting.html, board display + layout of board settings" —
palette block highlighted (huge), arrow at the small preview board.
## Root cause
platform.css `.pboard__swatches { repeat(5, minmax(0, 1fr)) }` stretched 5 presets over the ~520px controls column
(~120px each); `.pboard__grid` gave the preview `minmax(0, 280px)`. `.pboard__board` had no height, so
`BoardRenderer.resize()` used the viewport-height cap; settings-board.js resized only at mount (Look tab hidden then).
## Fix
- Grid preview column 280 → 400px (board 367px on desktop); `.pboard__board { aspect-ratio: 1 }` → resize fits width.
- Swatches `repeat(auto-fill, minmax(56px, 76px))`; ≤768px `repeat(5, minmax(0, 76px))` (one row, 53px at 360px).
- Custom colours `repeat(auto-fill, minmax(112px, 1fr))` → 4 in a row on desktop.
- settings-board.js: ResizeObserver on the preview box, refit on width change only.
## Verification
- New test in `client/tests/widget-system-css-regressions.test.js` (fails on old CSS/JS, passes now).
- `features/widget-system/board517.js` (own server :3103, throwaway DB), 6 themes × 1280/390/360:
  board ~250 (user screenshot, not re-measured) → 367px desktop, swatch ~120 → 76px, phone swatches 1 row (59/53px), overflow 0. Shots in `screenshots/517-board/`.
- `npm test` passes. cache-bust OK.
