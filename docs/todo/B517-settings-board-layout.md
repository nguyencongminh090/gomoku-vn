# B517 — Settings › Bàn cờ: oversized palette swatches, thumbnail-size live preview
**Status:** ✅ FIXED 2026-12-01 (uncommitted, ui/widget-system)
**Area:** client/css/platform.css `.pboard__*` (≈290-318), client/js/settings-board.js `mount()`
**From:** user screenshot (Zen light, desktop), 2026-12-01: "fix UI for setting.html, board display + layout of board settings"

## Problem
5 palette swatches spread across the whole controls column (~120px tiles each), custom colours in 2 columns,
while the live board preview sat in a 280px column (~250px board). The preview was sized once at mount.
## Scope
1. Compact swatches, wider preview column, preview refits when its column width changes.
## Don't
- Change BoardRenderer / board.js sizing, or the board look itself.
## Traps
- `BoardRenderer.resize()` on an auto-height parent caps size by viewport height below the fold → square box.
- The Look tab is hidden at mount (width 0 → 160px board) → refit on width change, width only (no RO loop).
## Done when
- Real browser 6 themes × 1280/390/360: board fills its box, swatches on one row, no page overflow; CSS test.
