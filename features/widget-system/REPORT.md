# Phase 5: Widget System Migration Report

Branch: `ui/widget-system` (branched from `dev`; not merged, pushed, or deployed)  
Date: 2026-12-01  
Spec: [SPEC.md](SPEC.md) · Inventory: [INVENTORY.md](INVENTORY.md) · Living 6-theme gallery: [gallery.html](gallery.html)

---

## 1. Shared Foundation (Phase 3)
- **`client/css/tokens.css`**: Added per-skin tokens across all 6 skin blocks (`--c-border-strong`, `--c-focus`, `--c-on-danger`, `--ctl-r`, `--ctl-r-sm`, `--ctl-r-pill`, `--ctl-r-card`), tightened light-mode `--c-warning` (`#8f5500` → `#7d4a00`) for ≥ 4.5:1 badge contrast, and added the skin-independent control scale (`--ctl-h-sm: 32px`, `--ctl-h-md: 40px`, `--ctl-h-lg: 48px`; `40/44/48px` at `≤ 860px`).
- **`client/css/components.css`**: Created the single shared widget stylesheet covering all 11 roles (buttons, inputs/textareas, selects with token-driven custom chevron, switches/checkboxes/radios, chips/tags, tabs, segmented controls, badges/dots, progress bars, small cards, modals/popovers/toasts) in all states (`default`, `hover`, `active`, `focus-visible`, `disabled`, `loading`, `error/invalid`) with `prefers-reduced-motion` support and backward-compatible class aliases. Linked on all 18 HTML pages (`tokens.css` → `components.css` → page CSS).
- **`client/tests/skin-contrast.test.js`**: Extended automated WCAG AA contrast checks for `--c-border-strong` (≥ 3:1), `--c-focus` (≥ 3:1), and `--c-on-danger` on `--c-danger-fill` (≥ 4.5:1) across all 6 themes (164/164 tests pass).

---

## 2. Page-by-Page Migration Summary (Phase 4)

| Page(s) | CSS File(s) Updated | What Changed |
|---|---|---|
| `settings.html` + shared platform base | `platform.css`, `settings-panel.css`, `pwa-banner.css` | Removed duplicate `--c-border-strong`, `.pbtn`/`.pchip`/`.ptab` base overrides, and hardcoded `.pset --ctl-r: 14px` / `--m-r: 10px` / `--m-r-lg: 14px`; preserved custom select chevron via `background-color`; unified `.gset-*` and `.pwa-banner` onto tokens. |
| `login.html` | `login.css` | Removed duplicate `--c-border-strong`; unified `.tabs`/`.tab-btn`, `.field input`, `.btn`/`.btn-primary` onto `--ctl-r`/`--ctl-r-pill`, `--ctl-h-lg`, `--c-on-brand`, `:focus-visible`, `:disabled`, and `[aria-invalid="true"]`. |
| `puzzles.html`, `puzzle.html`, `puzzles-mine.html`, `puzzle-editor.html`, `admin.html` | `puzzles.css` | Unified `.pz-tag`, `.pform` inputs/selects/textareas, `.pz-progress` (≥ 3:1 `--c-border-strong` track boundary), and `.pz-card` (`16px` padding, `--ctl-r-card`, flat elevation). |
| `club.html`, `clubs.html` | `club.css` | Replaced hardcoded `12px`/`16px`/`6px`/`999px` radii and `44px` overrides with `--ctl-r`, `--ctl-r-card`, `--ctl-r-sm`, `--ctl-r-pill`, `--ctl-h-md`, `--ctl-h-sm`, and `--c-focus`. |
| `profile.html` | `profile.css` | Removed duplicate `.pbtn` borders/radii; unified `.pf-wdl` progress bar border (`--c-border-strong`) and radius (`--ctl-r-pill`). |
| `rankings.html` | `rankings.css` | Unified `.pchip`, `.ptabs`/`.ptab`, `.ppager .pbtn`, and `.psearch` onto `--ctl-r-pill`, `--ctl-h-md`, and `--c-border-strong` (LED arena tokens untouched). |
| `social.html` | `social.css` | Unified `.sc-ibtn` and `.sc-search input` onto `--ctl-h-md`, `--ctl-r`/`--ctl-r-pill`, `--c-border-strong`, and `--c-focus`. |
| `replay.html` | `replay.css` | Unified `.rp-speed.pseg` and `.rp-switch` onto `--ctl-r-pill`, `--c-border-strong`, and `44×24px` switch geometry. |
| `tournament.html`, `tournament-match.html` | `tournament.css` | Unified `.team-box` and `.team-builder__field input/select` onto `--ctl-h-md`, `--ctl-r`/`--ctl-r-card`, `--c-border-strong`, and `--c-focus`. |
| `index.html` (Home & Phòng) | `rooms-h.css` | Unified `.vbtn`, `.vicon-btn`, `.vtab`, `.vtab__n`, `.vselect`, `.vsearch` onto `--ctl-r-pill`, `--ctl-h-md`, `--c-border-strong`, and `--c-focus`. Desktop Home `#424` (`home-lamp.css`) and phone Home `#418` (`home-hero.css`) left untouched. |
| `room.html` | `room.css`, `room-arena.css` | Unified `.settings-panel .setting-select`, `.rmenu`, and `.rules-pop` onto `--ctl-r`/`--ctl-r-card`, `--c-border-strong`, and `--c-focus`. `BoardRenderer`, board canvas, stones, and mobile top scoreboard `#413` left untouched. |
| `diagnostic.html` | `diag.css` | Linked `tokens.css` + `components.css`; migrated `.diag-btn`, `.diag-input`, `.diag-textarea` onto `--ctl-r`, `--ctl-h-lg`, `--c-brand`, `--c-border-strong`, and `--c-focus`. |
| `offline.html` | `offline.html` (inline) | Aligned standalone offline button with Arena brand tokens, `44px` height, hover/active/focus-visible, and `prefers-reduced-motion`. |

---

## 3. Verification (Phase 5)
- **`npm test`**: **300/300 test suites, 5,401/5,401 tests PASSED** (including `skin-contrast.test.js`, `settings-page.test.js`, `login-always-light.test.js`, `room-btn-primary-style.test.js`, `puzzle-solve-page.test.js`, `clubs-list-page.test.js`, `clubs-pages.test.js`).
- **`node scripts/cache-bust.js`**: `OK: every ?v= matches its file's content hash`.
- **Before/After Screenshots**:
  - `features/widget-system/screenshots/before/`: 78 PNGs (Arena dark & light, `390×844` & `1440×900`).
  - `features/widget-system/screenshots/after/`: **228 PNGs** (19 views × 2 viewports × all 6 themes: Arena, Zen, Bento × dark, light).
  - `features/widget-system/screenshots/gallery/`: 3 full-page gallery previews; ruler check confirmed exact `32 / 40 / 48 px` row alignment with `0` console errors.

---

## 4. Remaining / Unverified Items
- `tournament-match.html` requires a live `?match=` ID to render an active match screen without redirecting; its CSS (`room.css`, `room-arena.css`, `tournament.css`) is migrated and verified via `tournament-match-board-css.test.js`, while live before/after shots were only captured at `390×844` before.
- `oauth-complete.html` has 0 CSS and 0 interactive widgets (OAuth redirect helper only).
- `after/` screenshots for `settings.html` were captured right before the final one-line `platform.css` `background` → `background-color` fix that restores the custom chevron on `.pform select`; tests and cache-bust were re-run after that fix.
- `before/` and `after/` PNG directories are saved locally under `features/widget-system/screenshots/` (not committed to git to avoid bloating repo history; `INVENTORY.md`, `SPEC.md`, `gallery.html`, and `REPORT.md` are committed).
