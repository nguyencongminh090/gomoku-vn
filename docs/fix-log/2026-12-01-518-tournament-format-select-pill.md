# 2026-12-01 23:56 — #518 Tournaments format select restyled as a filter chip
## Prompt
User screenshot (Zen light, desktop): "Fix UI: (about widget)" — arrow at the "Mọi thể thức" select.
## Root cause
#511 moved `.filter-pill` to the tonal chip look but `.filter-select` kept its boxed field style (lobby.css:
1px border, 8px radius, 36px), and lobby-zen.css overrode it to radius 0, surface-2 fill, padding-left 0, xs text.
## Fix
- lobby.css `.filter-select`: chip tokens (`--ctl-h-md`, `--ctl-r-pill`, ink `--ctl-fill-pct` fill, no border,
  `--ctl-px-md` left padding, 700 weight) + hover fill; chevron from components.css kept (`background-color` only).
- lobby-zen.css: removed the `body.zen-lobby .filter-select` override. components.css untouched. cache-bust --write.
## Verification
- New test in `client/tests/widget-system-css-regressions.test.js` (failed before, passes now).
- `features/widget-system/filter518.js` (own server :3104, throwaway DB), 6 themes × 1280/390/360: select 40px
  desktop / 44px phone, radius 999px, fill identical to the chip; overflow 0. Shots in `screenshots/518-filter/`.
- `npm test` passes. Not checked: native option-list popup look (OS-drawn).
