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

## Round 2 (same day, after prod showed it again)
User console on prod (Chrome, dpr 1): q=44, cssSize 910, rect integral, so size/position snapping was already exact and lines were still uneven (and a Firefox phone layout screenshot lost its horizontal lines). The remaining cause is the browser rounding a 1 CSS px non-scaling stroke under crispEdges (stone lines sit on integer device px and render 2 px, rounding differs per engine).
Fix: when `_q` is set the grid is drawn as filled `<rect>`s whose edges are whole device px (interior t = max(1, round(dpr)) px, outer 2t); strokes stay only as the fallback (q < 8). Tests: +6 cases (all rect edges on device px, one shared interior thickness).
Verified: Chrome scan 192 size/dpr combos, both themes: 190 clean; the 2 odd ones (dpr 1.75 paper, 2.25 stone, one line in both axes at one size) look like the scan window clipping a line. Firefox headless render of a phone-width board: all lines present.
Not verified: the user's Firefox with the real room page; dpr 2.25 corner alignment (1/dpr is not a CSS layout unit).
