# 2026-12-01 — #515 Settings selected tab ring clips its label ("Hồ sơ")
## Prompt
User screenshot (Zen light, desktop): ring around the selected "Hồ sơ" tab cuts the label → "Sửa ngay".
## Root cause
platform.css `.pset__tabs .ptab { padding: 8px 0 10px }` + `.pset__tabs { gap: 22px }` — the pre-#511 underline-tab
layout (spacing between tabs, none inside). #511 made the selected `.ptab` a tinted pill with an inset ring, so the
pill's box = content box: ring flush on the icon, label's last glyph past the rounded edge. Hover fill same.
## Fix
- `.pset__tabs` gap 22px → `--space-1`; `.ptab` padding `8px var(--ctl-px-sm) 10px` (12px inside the pill).
- Dropped the 860px gap overrides (18px / `--space-4`) and the ≤400px 12px gap + 16px-icon block.
- ≤520px: tab icons hidden (`.pset__tabs .ptab > .icon`), labels stay (#214). Measured: 4 padded pills with
  icons need ~465px; at 360px the row has 339px, so icons can't stay without scrolling (row already overflowed 5px).
## Verification
- New test in `client/tests/widget-system-css-regressions.test.js` (no zero side padding, gap = --space-1): failed before, passes after.
- `features/widget-system/tabs515.js` (own server :3102, throwaway DB), every tab forced to the selected look,
  6 themes × 1280/390/360: before L0/R0 everywhere + 360px overflow 5px → after 12px/12px, overflow 0. Shots in `screenshots/515-tabs/`.
- `npm test` passes. cache-bust OK.
