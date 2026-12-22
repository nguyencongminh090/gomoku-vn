---
name: board-svg-pixel-grid
description: Why SVG board lines go missing, uneven or soft, when the board must refit, and the zoom/DPR/size matrix that proves a fix
domain: gomoku-vn
tags: board,svg,device-pixel-ratio,resize,rendering,touch,testing
apply_when: "before editing client-v2/src/shared/js/board.js sizing or grid drawing, CSS around a board host, or on a report of missing / thick / blurry lines or wrong taps"
sources: "2026-12-13-board-grid-uneven-lines, 2026-12-13-board-grid-room-size, 2026-12-13-mobile-grid-weight, 2026-12-21-room-grid-resolution, 2026-12-21-board-grid-offset, 2026-12-21-mobile-paper-edges, 2026-12-21-room-mobile-center, 2026-12-21-stone-background, 2026-12-11-b617-puzzle-phone-cls, 2026-12-11-b618-puzzle-tablet-cls"
last_reviewed: 2026-12-22
confidence: high
---
# Board grid: device pixels, refit triggers, proof

## Why this note exists
Six grid fixes in nine days (12-13 → 12-21). Each was right for the size it was tested at and broke at another zoom, board size or offset; two of
them undid an earlier one (`crispEdges`, then the sub-pixel `translate`).

## Facts and rules
1. `BoardRenderer` (`shared/js/board.js`) is the only renderer: room, tournament match, replay, puzzles, home, settings preview. A change
   there reaches all of them. It is locked for `ui/*` work; edit it only when the board itself is the task.
2. Geometry is in units (cell = `P` = 40). `resize()` picks `_q` = whole device px per cell; `_computeGeometry()` snaps the margin to it. Phone
   Room + Paper + edge labels (`tightPhoneEdges`) is a separate branch: it fills the width, so neighbouring cells may differ by 1 device px.
3. **Never `shape-rendering="crispEdges"` on the grid, and never a compensating `translate`.** A flex-centred host sits at a fractional CSS
   offset; `crispEdges` then rounds both edges of a thin rect to the same pixel and the line vanishes (11 of 60 cases). Lines are filled rects with
   `geometricPrecision`: a line between pixels looks softer but is never lost. That softness is the accepted tradeoff.
4. **Refit triggers.** The host's CSS size does not change in most of these, so `ResizeObserver` alone misses them:
   cell count (room mounts at 17, then gets 19) · `devicePixelRatio` (zoom, other monitor: `matchMedia('(resolution: …dppx)')`, re-armed after
   each change) · crossing the compact breakpoint · coordinate style (edge/cell margins change the viewBox). A new input to
   `_computeGeometry()` needs its own trigger, and its listener removed in `destroy()`.
5. Never call `resize()` per move (#90 scroll jump): moves use the incremental path in `setState()`.
6. Line weight: desktop `round(dpr)` device px; compact ≈ 0.5 CSS px, minimum 1 device px (3 px per 59 px cell looked twice as heavy).
7. The board mounts after first paint. Reserve its square in CSS (`aspect-ratio: 1`) or the panel below jumps (CLS 0.37, #617/#618).
8. Colours: the host's gutter and the SVG background are the same colour, so no overlay or gradient on one of them (seams on Stone).
9. Touch: `touch-action: pan-x pan-y` on `.gboard`, so one finger scrolls the page; the board takes over only when pinching or zoomed. `_onTouchEnd`
   calls `preventDefault()` before any guard (#104). Taps map through the viewBox: after a geometry change, test the four corner cells.

## Verify before calling it fixed
- `cd client-v2 && npx vitest run tests/board-pixel-grid.test.ts` checks geometry only. **Painted pixels need** `e2e/board-grid-pixels.spec.ts`
  (counts lines in a screenshot; DPR 1 only, so scan the other ratios ad hoc), on Chromium, Firefox **and** WebKit.
- Matrix: 17 and 19 cells × Paper and Stone × edge and cell labels × DPR 0.8, 1, 1.25, 1.5, 2, 2.625, 3 × even and odd host widths, plus a
  **change** of each at a fixed host size. Expect n (Stone) or n+1 (Paper) lines per axis.
- Say which device was emulated. No fix in this list was confirmed on the reporter's own hardware.

## Do not use when
Stone art, move legality, or page layout around the board (`mobile-layout-zen-ui.md`).

## Related
`mobile-layout-zen-ui.md`, `ui-ux/perf-core-web-vitals.md`, `engineering-method-lessons.md`; #90 #104 #617 #618 #658.
