# 2026-12-01 — #514 Settings "Xoá ảnh" red text below 4.5:1 on the avatar tile
## Prompt
Do #514 (found by the #511 real-browser pass on ui/widget-system).
## Root cause
`#st-avatar-remove` is a transparent ghost button, so its backdrop is the avatar tile's `--tint`
(`--c-brand` 16% into `--c-surface`), not `--c-surface`. `--c-error` is tuned for the plain surface; in Zen
(brand = ink grey) and Bento light the tint shifts luminance toward the red: Zen dark 3.65, Zen light 4.06,
Bento light 4.40. Pre-existing (button had no own fill before #511 either).
## Fix
platform.css:433 `color: color-mix(in srgb, var(--c-error) 70%, var(--c-ink))` — lighter red in dark modes,
darker in light. Computed on the tint: ≥4.75 (Zen dark) … 7.28; on the ghost hover fill ≥6.07. Chose this over
`.pbtn--danger` (Scope option 1) because the tonal danger fill keeps raw `--c-error` text and is ≤ the same ratio.
## Verification
- New test in `client/tests/widget-system-css-regressions.test.js` computes the ratio from tokens.css for all 6
  themes (≥4.5): failed before, passes after.
- `features/widget-system/real511.js` (own server, throwaway DB): /settings.html 24/24 ok in 6 themes × desktop/phone;
  summary left with only the pre-existing flaky /tournament.html goto timeout (also in HEAD's summary).
- `npm test`: 301 suites, 5421 tests pass. cache-bust OK.
