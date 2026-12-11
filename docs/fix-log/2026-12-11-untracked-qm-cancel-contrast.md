# 2026-12-11 12:08 — untracked Phone quick match: "Huỷ tìm" invisible in dark mode
## Prompt
Hotfix, no TODO item: on phones the quick-match cancel link is nearly invisible on the cream search pill.
## Root cause
`home-hero.css` (#418) paints `.hq-search` with `--hh-chip-bg`, cream in **both** colour modes, but did not
recolour the pill's cancel link. It kept `shell.css`'s `#qm-actions .hq-cancel` theme tokens (`--c-ink` on
`--c-fill`), which flip to light ink in dark mode. Measured 1.06:1 dark, 9.7:1 light (v1 and v2 alike).
## Fix
`client/css/home-hero.css`, inside the phone query: cancel link (rest + hover) uses `--hh-amber-ink` on a
`--hh-scrim` tint, both mode-independent like the pill. Desktop (`home-lamp.css`, dark pill) untouched.
## Verification
- `client/tests/home-search-cancel-contrast.test.js` (failed 4/4 before the fix): ≥ 4.5:1, rest + hover, both modes.
- Chromium 390x844, V2_ROOT on and off, temp DB: dark 1.06 → 10.79 (hover 9.05), light 9.7 → 10.79.
- Not checked: Safari / a real phone.
