# 2026-12-13 — Board grid: some lines drawn thicker than the rest
## Prompt
"Bàn cờ đôi lúc bị lỗi nét mảnh và nổi vài line" (screenshot: stone theme, a few grid lines bolder than neighbours).
## Root cause
`BoardRenderer.resize()` only made the *board size* a whole number of device px per cell. The grid starts at margin `m` (34 units, not a multiple of the 40-unit cell), so the first line sat on a fractional device px; and a board centred by flex sits at a fractional CSS offset. With `crispEdges` + non-scaling 1 px strokes, lines on different sub-pixel phases round to 1 or 2 device px.
## Fix (client-v2/src/shared/js/board.js)
- `_computeGeometry`: margin (and the phone crop) rounded to whole device px from `this._q` (px per cell, set by `resize`); `resize` steps q down if snapping would overflow the container.
- `_alignToPixels`: translate the SVG by the sub-pixel remainder so its corner is on a device pixel.
- Test: `client-v2/tests/board-pixel-grid.test.ts` (49 cases: dpr 1–3, widths, both themes; fails on old code).
## Verification
Chrome (headless, flex-centred board, stone theme, 140 size/dpr combos, pixel scan of grid-line widths): before 2 bad (dpr 1.75), after 0. `npm test` 4711 + vitest 445 pass; cache-bust OK.
Not verified: the user's exact screen/zoom; browser-zoom or monitor change without a resize does not re-snap; paper theme showed no defect in the scan.
