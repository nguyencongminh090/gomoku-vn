# B515 — Settings selected tab ring clips its label ("Hồ sơ")
**Status:** ✅ FIXED 2026-12-01 (uncommitted, ui/widget-system)
**Area:** client/css/platform.css:185-186 (`.pset__tabs` gap 22px, `.pset__tabs .ptab` padding `8px 0 10px`), 400/860px media blocks
**From:** user screenshot (Zen light, desktop), 2026-12-01   **Depends:** ui/widget-system (#511)

## Problem
Settings tabs keep the old underline-tab layout: zero horizontal padding, spacing via 22px gap. #511 gave the
selected `.ptab` a pill tint + inset ring, so the ring hugs the icon and the label's last glyph spills past it.
## Scope
1. Settings tabs get horizontal padding inside the pill; gap shrinks so the row width stays about the same.
## Don't
- Change the shared `.ptab` look in components.css or other pages' tabs.
## Traps
- 4 labelled tabs must still fit 360px (≤400px block: 16px icons) without scrolling.
## Done when
- Real browser: label + icon inside the ring for every tab, 6 themes × desktop/360/390px; row does not overflow at 360px.
- CSS regression test; npm test passes.
