# B618 — /puzzle/:id shifts on tablet portrait when the board mounts
**Status:** ✅ FIXED 2026-12-11 (branch `fix/puzzle-tablet-cls`)
**Area:** `client/css/puzzles.css`, `client/js/board.js` resize() (read)
**From:** #617 browser pass, 2026-12-11   **Depends:** —

## Problem
800×1100: CLS 0.606 on `.pz-solve__side`. Single column (≤860px) but not compact (>768px).

## Scope
1. Reserve the board's box for 769–860px, matching the size `resize()` picks there.
## Don't
- Don't change board rendering or puzzle rules.
## Traps
- A plain square host removes the viewport-height cap `resize()` applies above 768px.
## Why this way
Same layout reservation as #617.
## Done when
- CLS < 0.1 at 800×1100, board size unchanged.
