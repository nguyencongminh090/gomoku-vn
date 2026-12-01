# 2026-12-01 — untracked ui/widget-system code-review fixes
## Prompt
"Review widget-system" → /code-review medium found 7 important + 3 nit regressions; user: "fix all".
## Root cause
Moving control styles into the shared components.css layer dropped or overrode page rules:
- platform.css `.mseg { align-items: center }` beat the shared `stretch`, and the old `.mseg__opt`
  min-height went away, so options collapsed to text height.
- Page rules (lobby, lobby-zen, puzzles admin) used the `background:` shorthand, which erases the shared
  select chevron `background-image`.
- `--shadow-pop` aliased to `var(--shadow)`, which is `none` in Zen, so `inset …, var(--shadow-pop)` became invalid.
- `.pform input:not()×4` reached specificity (0,5,1), beating the F2 phone 16px rule (iOS zoom) and the club weight rule.
- diagnostic.html has no skin-preload, so controls took the Arena-dark `:root` tokens on a paper page.
- The B306 phone 44px floors were removed (`--ctl-h-sm` is only 40px on phones).
- The shared `::after` underline doubled tournament's own border-bottom underline.
- main.css global `:focus-visible !important` painted `--c-brand`, so `--c-focus` was never shown.
- `.mback` was missing from the reduced-motion list.
## Fix
- platform.css: real `--shadow-pop` values, no `.mseg` align override, 44px phone floor
  (.pchip .ptab .padd input .mtbtn--sm .mseg__opt).
- rooms-h.css: 44px phone `.vselect`.
- lobby/lobby-zen/puzzles: `background-color` plus chevron padding.
- components.css: `.pform input:where(:not…)`, no `.sub-tabs__btn` ::after, `.mback` in reduced motion.
- diag.css: body.diag maps the --c-* tokens to the paper (Zen-light) palette.
- main.css: outline uses `var(--c-focus, var(--c-brand))`.
## Verification
- client/tests/widget-system-css-regressions.test.js (9 static guards).
- npm test: 301 suites / 5410 passing.
- cache-bust OK.
- Real Chromium pass, pre (HEAD) vs post (working tree), on servers with throwaway DBs (:3102/:3101):
  - `.mseg__opt` height: 24 → 32 px desktop, 24 → 44 px phone.
  - Phone: `.pchip` and `.mtbtn--sm` 40 → 44, `.padd input` 38 → 44, `.vselect` 40 → 44 px.
  - Phone `.pform` input font-size: 14 → 16 px.
  - `.filter-select` chevron: none → drawn.
  - Zen `inset…, var(--shadow-pop)`: computed `none` → real shadow.
  - Keyboard focus ring: brand #4f7d1c → --c-focus #8bc34a.
  - Tournament active sub-tab: ::after 63px + border 79px → border only.
  - diagnostic page: field #121212 → #fff, quiet button #282828 → #f1f1ef.
- Found during the pass: the first `.vselect` phone rule had landed inside the multi-line `.vselect` block,
  where it was silently void. Moved it to top level; the test now asserts it sits at brace depth 0.
- `.mback` with reduced motion already computed a 0s transition before the fix (a global duration token),
  so finding 9 had no visible effect. The explicit list entry is kept.
- Not measured: club `.pform` font-weight (needs a club fixture).
