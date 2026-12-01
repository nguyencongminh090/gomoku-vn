# B518 — Tournaments: "Mọi thể thức" select is a flat grey box beside the #511 chips
**Status:** ✅ FIXED 2026-12-01 (uncommitted, ui/widget-system)
**Area:** client/css/lobby.css `.filter-select`, client/css/lobby-zen.css
**From:** user screenshot (Zen light, desktop), 2026-12-01: "Fix UI (about widget)", arrow at the format select

## Problem
#511 turned `.filter-pill` into tonal chips but left `#tournament-format-filter` boxed (lobby.css) and, in Zen,
flattened to a square grey box with the label flush to its left edge (lobby-zen.css override).
## Scope
1. Format select = same tonal pill as the chips (height, radius, fill, padding, weight), all 6 themes.
## Don't
- Touch the shared select base in components.css (other selects keep the field look).
## Traps
- `background` shorthand would erase the components.css chevron → `background-color` only (CSS test guards it).
## Done when
- CSS test + real browser 6 themes × 1280/390/360: select height/radius/fill = chip's, no overflow.
