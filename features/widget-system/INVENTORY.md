# Phase 1: Widget System Inventory

Date: 2026-12-01  
Branch: `dev` (read-only audit; no client/server code modified)  
Scope: All 20 HTML pages in `client/*.html`, 26 CSS files in `client/css/*.css`, and 87 JS files in `client/js/**/*.js`.

---

## 1. Executive Summary

- **Severe fragmentation across every widget role:** Buttons alone have **35+ distinct classes** spread over **15 CSS files**, and even the supposed "shared" platform classes (`.pbtn`, `.pchip`, `.ptab`, `.pbadge`) are **redefined with conflicting heights, radii, and borders** in 4–6 page stylesheets (`platform.css`, `club.css`, `profile.css`, `puzzles.css`, `rankings.css`, `social.css`, `shell.css`).
- **Row misalignment from inconsistent control heights:** Controls placed in the same row mix heights of `28px`, `30px`, `32px`, `34px`, `36px`, `38px`, `40px`, `44px`, and padding-only auto heights (e.g., `10px 12px`, `8px 10px`, `6px 10px`).
- **Missing interactive & form states:** Across all audited widget rules:
  - `:focus-visible` is absent on most `.btn*` and `.pbtn*` rules (only 12 input rules and `.mtbtn`/`.mseg__opt`/`.pz-chip`/`.pchip` define it explicitly).
  - `loading` / `[aria-busy="true"]` has **0 shared CSS definitions** across the entire repo.
  - `error` / `[aria-invalid="true"]` exists only on `.cb-in` (`club.css`); all other inputs/selects/textareas lack an invalid state.
  - `:disabled` is missing on many secondary/ghost/icon button and input variants.
- **Skin & contrast breakage from hardcoded literals:**
  - Non-token literal colours (`#hex` + `rgba()`) appear in 20 CSS files (highest: `home-hero.css` 45, `home-lamp.css` 47, `rankings.css` 40, `main.css` 38, `game.css` 32, `tournament.css` 30, `room.css` 28, `shell.css` 24, `puzzles.css` 21).
  - Hardcoded radii (`8px`, `10px`, `12px`, `14px`, `16px`, `26px`, `999px`) ignore Zen's `2px` (`--radius`) and Bento's `12px`/`18px` tokens.
  - `--c-border-strong` (required for WCAG 3:1 control boundaries) is **not in `tokens.css`** — it is duplicated in `platform.css:17` and `login.css:12`, while other pages fall back to `--c-border` (10% alpha, fails 3:1).
- **Browser-default ("classic") controls still present:** Unstyled `<select>`, `<input type="checkbox">`, `<input type="radio">`, `<input type="range">`, and unclassed `<button>` elements appear on `index.html`, `room.html`, `tournament-match.html`, `settings.html`, `club.html`, `admin.html`, `puzzle-editor.html`, `replay.html`, and `offline.html`.

---

## 2. Page Map (20 HTML Pages)

| Page | Route | CSS Files Loaded | Locked / Special Constraints (`DESIGN.md`) |
|---|---|---|---|
| `index.html` | `/` & `/#rooms` | 15 (`main`, `tokens`, `shell`, `lobby`, `lobby-zen`, `home-hero`, `home-lamp`, `rooms-h`, `rooms-hall`, `settings-panel`, `pwa-banner`, etc.) | Desktop Home `#424` (`home-lamp.css`) locked; Phone Home `#418` (`home-hero.css`) hero photo + glass "Tạo phòng" button; Phòng tab `#364` (`rooms-h.css`). |
| `login.html` | `/login.html` | 4 (`main`, `tokens`, `login`, `pwa-banner`) | Auth tabs, password toggle, primary submit + guest button. |
| `room.html` | `/room.html` | 9 (`main`, `tokens`, `game`, `room`, `room-arena`, `rules-guide`, `settings-panel`, etc.) | `BoardRenderer` / board canvas / stones locked. Phone top scoreboard `#413` locked. |
| `rankings.html` | `/rankings.html` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `rankings`, etc.) | LED arena `--led-*`/`--flap-*` tokens; filter chips, scope tabs, search. |
| `social.html` | `/social.html` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `social`, etc.) | Messenger 3-pane `#370`; presence dots, composer, icon buttons. |
| `profile.html` | `/u/:username` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `profile`, etc.) | Editorial CV sheet `#403`; inverted sidebar, W/D/L & level bars; no `A · B · C`. |
| `settings.html` | `/settings.html` | 6 (`main`, `tokens`, `platform-shell`, `platform`, `settings-panel`, etc.) | Bento tiles (`ui/settings-profile-bento`); switches, audience radio segments, opaque fills. |
| `clubs.html` | `/clubs.html` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `club`, etc.) | Discover view `#446`; search, filter chips, featured cards, club rows. |
| `club.html` | `/c/:slug` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `club`, etc.) | `#446` + `#474` softened tonal pills/fields; native `<dialog>` sheets, polls, checkboxes. |
| `puzzles.html` | `/puzzles` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `puzzles`, etc.) | F508 Training Path; difficulty chips, progress bars (`ui-audit-2026-11-30` F1/F8). |
| `puzzle.html` | `/puzzle.html` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `puzzles`, etc.) | Board locked; solve controls (`.mtbtn`, `.mbtn`). |
| `puzzles-mine.html` | `/puzzles/mine` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `puzzles`, etc.) | JS-rendered `.pz-mine` cards, `.pz-rename` inputs, action buttons. |
| `puzzle-editor.html` | `/puzzles/new` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `puzzles`, etc.) | Board locked; `.mseg` tool segmented control, `.mbtn`, native `<select>`. |
| `replay.html` | `/replay.html` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `replay`, etc.) | Board locked; `.rp-ib` playback icon buttons, `.rp-switch`, `.pseg`, `<input type="range">`, `<select>`. |
| `tournament.html` | `/tournament.html` | 8 (`main`, `tokens`, `shell`, `lobby`, `tournament`, etc.) | `.sub-tabs__btn`, `.btn-confirm`/`.btn-secondary`, `.modal-overlay`, `.team-builder__field`. |
| `tournament-match.html` | `/tournament-match.html` | 10 (`main`, `tokens`, `game`, `room`, `room-arena`, `tournament`, etc.) | Board locked; room dock + tournament controls + unclassed `<button>`. |
| `admin.html` | `/admin` | 7 (`main`, `tokens`, `platform-shell`, `platform`, `puzzles`, etc.) | `.ptab`, `.pbtn`, `.pform`, `.ri-search`, native `<select>`/`<textarea>`. |
| `diagnostic.html` | `/diagnostic.html` | 2 (`tokens`, `diag`) | Self-contained `.diag-btn`, `.diag-input`, `.diag-textarea`, `.diag-lang`; clock sync rules apply. |
| `offline.html` | `/offline.html` | 0 (inline `<style>`) | Single unclassed `<button>` ("Thử lại"). |
| `oauth-complete.html` | `/oauth-complete.html` | 0 | Tiny OAuth redirect helper; no interactive widgets. |

---

## 3. Inventory by Widget Role

### 3.1 Buttons (35+ classes across 15 CSS files)

| Class(es) | CSS File(s) | Pages / JS | Height | Padding | Font (size/wt) | Radius | Border | States Present | States Missing |
|---|---|---|---|---|---|---|---|---|---|
| `.pbtn` (+ `--primary`, `--ghost`, `--danger`, `--sm`) | `platform.css`, `club.css`, `profile.css`, `puzzles.css`, `rankings.css`, `social.css`, `shell.css` | `admin`, `club`, `clubs`, `profile`, `puzzles`, `rankings`, `replay`, `settings`, `social`; `admin-integrity-viz.js` | `var(--ctl-h)` (44px in `.pset`), `44px` (club/profile), `38px` (puzzles); `--sm`: `28px` (platform) vs `32px` (club) | `0 18px`, `0 14px`, `3px 10px`, `0 12px` | `14px`/700–800 (`--sm`: 13px/14px/`--text-xs`) | `var(--ctl-r)`, `999px`, `var(--radius-pill)` | `1px solid var(--line)`, `0`, `1px solid transparent`, `1px solid var(--c-border-strong)` | hover, active, disabled, selected | **focus-visible**, **loading** |
| `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-confirm`, `.btn-cancel`, `.btn-guest` | `lobby.css`, `lobby-zen.css`, `login.css`, `shell.css`, `tournament.css` | `index`, `login`, `room`, `tournament`, `tournament-match`; `tournament-*.js`, `room-ui.js` | auto (padding-only) | `11px 0`, `10px 20px`, `10px 10px 10px 24px`, `0` (lobby-zen!) | `14px`–`15px` / 600–700 (`--text-xs` in lobby-zen) | `0`, `var(--radius)`, `999px`, `9999px` | `none`, `none !important`, `1px solid var(--c-border)`, `1px solid var(--c-border-strong)` | hover, active (some), disabled (primary only) | **focus-visible**, **loading**, **disabled** (secondary/cancel/guest) |
| `.mtbtn` (+ `--quiet`, `--danger`, `--sm`), `.mbtn` (+ `--primary`) | `platform.css`, `puzzles.css` | `puzzles`, `puzzle`, `puzzle-editor`, `replay` | `38px` | `0 16px` | `--text-sm` / 600–700 | `999px` | `1px solid color-mix(...)` / `--c-border-strong` | hover, active, focus-visible, disabled, selected | **loading** |
| `.vbtn` (+ `--primary`, `--lg`) | `rooms-h.css` | `index` (Phòng tab); `rooms-h.js` | `36px` / `44px` | `0 14px` / `0 20px` | `--text-sm` / 700 | `var(--radius)` / `999px` | `1px solid var(--c-border)` | hover, active | **focus-visible**, **disabled**, **loading** |
| `.gset-btn` (+ `--primary`, `--secondary`) | `settings-panel.css` | `index`, `room`; `settings-panel.js` | auto | `8px 16px` | `14px` / 600 | `9999px` | `1px solid var(--c-border)` | hover | **active**, **focus-visible**, **disabled**, **loading** |
| `.btn-game`, `.btn-kick`, `.rdock__btn`, `.act`, `.seatcard__sit`, `.seatcard__stand`, `.gtoast__btn` | `game.css`, `room.css`, `room-arena.css` | `room`, `tournament-match`; `game-ui.js`, `room-ui.js`, `room-stage.js`, `renju-opening-ui.js` | `24px` (kick), `40px`–`44px` (game/dock) | `2px 6px`, `6px 10px`, `0 12px` | `10px`–`14px` / 600–700 | `var(--radius)`, `100px`, `999px` | `1px solid ...` | hover, active, selected | **focus-visible**, **disabled**, **loading** |
| Icon-only: `.cl-ib`, `.sc-ibtn`, `.rp-ib`, `.topnav__btn--icon`, `.modal__close`, `.password-toggle`, `.pwa-banner__close` | `club.css`, `social.css`, `replay.css`, `shell.css`, `lobby.css`, `login.css`, `pwa-banner.css` | All pages | `32px`, `36px`, `40px`, `44px`, auto | `0` or `6px`–`8px` | icon 16–20px | `50%`, `999px`, `var(--radius)`, `10px` | `0` or `1px solid var(--c-border)` | hover (most) | **focus-visible** (most), **active**, **disabled**, **44px mobile touch target** (several <44px) |
| `.diag-btn` (+ `--quiet`), `.diag-lang` | `diag.css` | `diagnostic.html` | `40px` | `0 16px` | `14px` / 700 | `10px` | `1px solid var(--rule)` | hover, active, disabled | **focus-visible**, **loading** |
| Special hero/page CTAs: `.hq-play`, `.hq-enter`, `.hh-create`, `.hl-act`, `.rk-skip`, `.pwa-banner__cta` | `lobby-zen.css`, `home-hero.css`, `home-lamp.css`, `rankings.css`, `pwa-banner.css` | `index`, `rankings`, all (PWA) | `44px`–`64px` | varies | `14px`–`18px` / 700–900 | `999px` | varies | hover, active, disabled (some) | Keep locked designs (`.hl-act`, `.hh-create`); unify focus-visible/disabled tokens |
| Unclassed `<button>` | none (browser default!) | `offline.html`, `room.html`, `tournament-match.html` | browser default | browser default | browser default | browser default | browser default | browser default | **All states** |

---

### 3.2 Inputs & Textareas (20+ patterns across 12 CSS files)

| Selector / Class | CSS File(s) | Pages / JS | Height | Padding | Font (size/wt) | Radius | Border | States Present | States Missing |
|---|---|---|---|---|---|---|---|---|---|
| `.pform input/textarea` | `platform.css` (generic & `.pset` override) | `admin`, `club`, `clubs`, `puzzle-editor`, `settings` | auto vs `44px` (`.pset`) | `10px 12px` vs `8px 14px` | `14px` | `var(--radius)` vs `14px` (`.pset`) | `1px solid var(--c-border-strong)` vs `var(--line)` | focus | **focus-visible**, **disabled**, **error/invalid**, **hover** |
| `.psearch input`, `.sc-search input`, `.online-users-search`, `.ri-search` | `platform.css`, `club.css`, `rankings.css`, `social.css`, `lobby-zen.css`, `puzzles.css` | `admin`, `club`, `clubs`, `index`, `rankings`, `social` | auto vs `44px` (`sc-search`) | `6px 10px`, `10px 12px 10px 36px`, `0 14px` | `14px`–`16px` / `--text-sm` | `var(--radius)`, `10px`, `12px`, `0` | `0`, `1px solid var(--c-border-light)`, `1px solid var(--c-border-strong)` | focus-visible (psearch), focus (online) | **hover**, **disabled**, **error**; `sc-search` & `online-users-search` fail 3:1 border |
| `.cb-in` (text/date/time/textarea) | `club.css` | `club.html` | `44px` / `72px` (textarea) | `10px 12px` | `16px` | `12px` (literal!) | `1px solid var(--cl-field-line)` | focus-visible, error | **hover**, **disabled** |
| `.form-group input` | `login.css`, `lobby.css` | `login`, `index` (modals), `tournament` | `44px` / auto | `10px 12px` / `12px 14px` | `15px`–`16px` | `var(--radius)` / `10px` | `1px solid var(--c-border-strong)` | focus | **focus-visible**, **error/invalid**, **disabled** |
| `.diag-input`, `.diag-textarea` | `diag.css` | `diagnostic.html` | auto / `88px` | `12px 14px` | `15px` | `10px` (literal) | `1px solid var(--rule)` | focus | **focus-visible**, **error**, **disabled** |
| `.pz-rename`, `.team-builder__field input`, `.cb-inline input`, `.pm-input` | `puzzles.css`, `tournament.css`, `platform.css`, `lobby-zen.css` | `puzzles-mine`, `tournament`, `club`, `index` | `38px`, `40px`, auto | `6px 12px`, `8px 12px`, `10px 12px`, `7px 9px` | `14px` / `--text-sm` | `var(--m-r)`, `var(--radius)`, `8px` | `1px solid var(--c-border-strong)` / `var(--c-border-light)` | disabled (pm-input only) | **focus-visible**, **error**, **disabled** (others) |
| `.hq-code__box` | `shell.css` | `index` (Home & Phòng) | `76px` (specialized 1-char code input) | `0` | `38px` / 900 | `16px` | `2px solid var(--c-border)` | focus-visible | Border contrast <3:1 at rest (`--c-border`); **error** state |
| `<input type="range">` (`.gset-range`, replay scrub) | `settings-panel.css`, `replay.css` | `index`, `room`, `replay` | browser default | — | — | — | browser default | — | **Custom track/thumb**, **focus-visible** |

---

### 3.3 Selects / Dropdowns (6+ patterns across 7 CSS files)

| Selector / Class | CSS File(s) | Pages / JS | Height | Padding | Font | Radius | Border | Notes / Issues |
|---|---|---|---|---|---|---|---|---|
| `.pform select` | `platform.css` | `admin`, `club`, `clubs`, `puzzle-editor`, `replay`, `settings` | auto vs `44px` (`.pset`) | `10px 12px` vs `8px 14px` | `14px` | `var(--radius)` vs `14px` | `1px solid var(--c-border-strong)` | Browser-default chevron; missing `:focus-visible`, `:disabled`, `:invalid`. |
| `.setting-select` | `lobby.css`, `room.css` | `index`, `room`; `room-ui.js` | `44px` (lobby) vs `40px` (room) | `0 40px 0 12px` vs `8px 10px` | `15px`/600 vs `14px`/600 | `var(--radius)` vs `8px` | `1px solid var(--c-border)` (<3:1!) | Two incompatible definitions in `lobby.css` & `room.css`! |
| `.filter-select` | `lobby.css`, `lobby-zen.css` | `index` | `36px` vs auto | `8px 10px` vs `4px 0` | `14px`/600 vs `--text-xs`/500 | `8px` vs `0` | `1px solid var(--c-border)` vs `none` | `lobby-zen.css` strips border & radius. |
| `.vselect` | `rooms-h.css` | `index` (Phòng) | `32px` | `0 10px` | `--text-sm`/700 | `999px` | `1px solid var(--c-border)` (<3:1!) | No hover/focus-visible/disabled states. |
| `.rx-declare-n` | `room.css` / `game.css` | `room` (`renju-opening-ui.js`) | auto | browser default | browser default | browser default | browser default | Unstyled native `<select>`. |
| `.team-builder__field select` | `tournament.css` | `tournament.html` | `40px` | `8px 12px` | `14px` | `var(--radius)` | `1px solid var(--c-border-strong)` | Browser-default chevron; no focus-visible/disabled/error. |

---

### 3.4 Toggles, Switches, Checkboxes & Radios

| Selector / Class | CSS File(s) | Pages / JS | Size | States Present | Issues |
|---|---|---|---|---|---|
| `.pswitch` | `platform.css` | `settings.html` | `h=30px` | checked | No `:focus-visible` ring on track; custom tokenless sizing. |
| `.gset-toggle` | `settings-panel.css` | `index.html`, `room.html` (`settings-panel.js`) | `h=24px` | checked | Different size (`24px` vs `30px`) and style from `.pswitch`; no `:focus-visible`. |
| `.rp-switch` | `replay.css` | `replay.html` (`role="switch"`) | `h=32px` | focus-visible, aria-checked | Third distinct switch implementation! |
| `.cl-hq .ptbl input[type="checkbox"]` | `club.css` | `club.html` | `20x20px` | checked | Only custom-styled checkbox in the repo; uses literal `border-radius: 6px`. |
| Native `<input type="checkbox">` & `<input type="radio">` | none | `index.html`, `club.html`, `settings.html` | browser default | browser default | Classic browser default appearance, inconsistent across themes/modes. |

---

### 3.5 Chips, Tags & Pills (13+ classes across 8 CSS files)

| Class(es) | CSS File(s) | Pages / JS | Height | Padding | Font | Radius | Border | Issues |
|---|---|---|---|---|---|---|---|---|
| `.pchip` | `platform.css`, `club.css`, `rankings.css`, `shell.css` | `club`, `clubs`, `profile`, `rankings` | `34px`, `38px`, `40px`, `44px` | `6px 14px`, `8px 15px`, `0 16px`, `0 18px` | `14px` / `--text-sm` (600–800) | `var(--radius)` vs `999px` | `0` vs `1px solid color-mix(...)` | **4 incompatible definitions** of the same class! |
| `.pz-chip` | `puzzles.css` | `puzzles.html` | `34px` | `4px 14px` | `--text-sm`/600 | `999px` | `1px solid var(--c-border-strong)` | Separate from `.pchip`; below 44px on mobile. |
| `.filter-pill` | `lobby.css`, `lobby-zen.css` | `index.html` | `36px` vs auto | `8px 14px` vs `0` | `14px` vs `--text-xs` | `999px` vs `0` | `1px solid transparent` vs `none` | Stripped to plain text in `lobby-zen.css`. |
| `.modal__chip` | `lobby.css` | `index.html` (`lobby.js`) | auto | `3px 10px` | `13px` | `999px` | `1px solid var(--c-border)` | Missing hover/focus-visible/selected states. |
| Static tags: `.rtag`, `.ptag`, `.pz-tag`, `.chat-msg__tag`, `.online-users-list__tag` | `shell.css`, `platform.css`, `puzzles.css`, `room-arena.css`, `lobby-zen.css` | All pages | `16px`–`28px` / auto | `0 4px` to `3px 10px` | `10px`–`14px` / 600–700 | `4px`, `var(--radius)`, `999px` | none / `--c-border-light` | `puzzles.css` difficulty tags failed AA contrast (`ui-audit-2026-11-30` F1); `10px` in chat tag is below 12px floor. |

---

### 3.6 Tabs (6+ systems across 10 CSS files)

| Class(es) | CSS File(s) | Pages | Height | Padding | Font | Style / Radius | Issues |
|---|---|---|---|---|---|---|---|
| `.ptabs` / `.ptab` | `platform.css`, `club.css`, `puzzles.css`, `rankings.css`, `shell.css` | `admin`, `club`, `puzzles`, `rankings`, `settings` | `32px` (platform) vs `40px` (club/rankings) | `8px 0 10px` vs `0 14px` / `0 16px` | `14px` (500 vs 800) | Underline in `platform.css` vs pill (`999px`) in `club.css`/`rankings.css`! | Same class renders as underline tabs on some pages and pills on others; no `:focus-visible`. |
| `.vtabs` / `.vtab` | `rooms-h.css` | `index` (Phòng) | `44px` | `0 12px` | `15px`/700 | Underline | No `:focus-visible`. |
| `.sub-tabs` / `.sub-tabs__btn` | `tournament.css` | `tournament.html` | auto | `8px 14px` | `14px`/600 | Underline/pill | Separate tab system; no `:focus-visible`. |
| `.tabs` / `.tab-btn` | `login.css`, `room.css`, `room-arena.css` | `login`, `room`, `tournament-match` | auto vs `40px` | `12px 0`, `7px 0`, `0 6px` | `12px`–`14px`/600–700 | `999px` vs `var(--radius)` | 3 conflicting definitions of `.tab-btn`; no `:focus-visible`. |
| `.cl-ch` | `club.css` | `club.html` | `40px` | `0 10px` | `14px`/700 | `8px` (literal) | Vertical channel list tab; no `:focus-visible`. |

---

### 3.7 Segmented Controls (4 separate implementations)

| Class(es) | CSS File(s) | Pages | Option Height | Track Padding | Radius | Issues |
|---|---|---|---|---|---|---|
| `.pseg` / `.pseg__opt` | `platform.css`, `replay.css` | `replay.html`, `settings.html` | `36px` (platform) vs `30px` (replay) | `4px` | `var(--ctl-r)` / `10px` vs `999px` | Hardcoded `10px` inner radius; inconsistent heights. |
| `.paudseg` | `platform.css` | `settings.html` (`role="radiogroup"`) | `36px` | `4px` | `var(--ctl-r)` | Duplicates `.pseg` with CSS grid columns. |
| `.mseg` / `.mseg__opt` | `platform.css`, `puzzles.css` | `puzzle-editor.html` | `32px` | `4px` | `26px` / `999px` (literals!) | Ignores Zen 2px skin radius; third copy of segmented control. |
| `.gset-segment` / `.gset-segment__opt` | `settings-panel.css`, `platform.css`, `shell.css` | `index.html`, `room.html` | auto (`6px 12px`) | `3px` | `9999px` vs `var(--radius)` | Fourth copy; overridden in 3 files; no `:focus-visible`. |

---

### 3.8 Badges, Counters & Presence Dots

| Class(es) | CSS File(s) | Pages | Height / Size | Padding | Font | Radius | Issues |
|---|---|---|---|---|---|---|---|
| `.pbadge` | `platform.css`, `club.css`, `profile.css`, `puzzles.css` | `club`, `profile`, `puzzles`, `admin` | auto | `2px 10px` vs `0` (profile!) | `11.5px`–`16px` / 600–700 | `var(--radius)` vs `999px` | 4 conflicting definitions; `11.5px` violates 12px floor. |
| `.topnav__badge`, `.ptab__n` | `main.css`, `shell.css`, `lobby-zen.css`, `platform.css` | All pages | auto | `4px 10px` vs `0` | `14px` / 500–700 | `9999px` vs none | Conflicting overrides across 3 files. |
| `.pdot`, `.cl-dot`, `.sc-dot`, `.live-dot` | `platform.css`, `club.css`, `social.css`, `rooms-h.css` | `index`, `club`, `social` | `6px` vs `8px` | — | — | `50%` | Inconsistent dot sizes and hardcoded presence colors in `social.css`. |

---

### 3.9 Progress Bars & Meters

| Class(es) | CSS File(s) | Pages | Height | Radius | Issues |
|---|---|---|---|---|---|
| `.pz-prog` / `.pz-bar` | `puzzles.css` | `puzzles.html` | `8px` | `999px` | Unfilled track contrast **1.12:1** light / **1.15:1** dark (`ui-audit-2026-11-30` F8 — fails 3:1 UI contrast). |
| `.pf-wdl`, `.pf-bar` | `profile.css` | `profile.html` | `8px` | `99px` | Separate implementation; hardcoded radius. |
| `.cl-poll__bar` | `club.css` | `club.html` | `6px`–`8px` | `999px` | Separate implementation. |

---

### 3.10 Small Cards, Tiles & Panels

| Class(es) | CSS File(s) | Pages | Padding | Radius | Border / Shadow | Issues |
|---|---|---|---|---|---|---|
| `.pcard`, `.ppanel` | `platform.css` | Platform pages | `var(--card-pad)` (`12px 16px`) / `20px` | `var(--card-radius)` / `var(--radius-lg)` | `1px solid var(--c-border)` + `0 1px 2px rgba(0,0,0,.05)` (literal!) | Literal shadow; `.ppanel` uses `20px` (off 4/8/12/16/24 scale). |
| `.pz-card`, `.pz-panel`, `.pz-mine` | `puzzles.css` | `puzzles*` | `14px` / `14px 16px` / `18px` | `var(--m-r-lg)` (literal 14px!) | `1px solid var(--c-border)` + `--shadow-card` | Off-scale paddings (`14px`, `18px`); ignores Zen 2px radius; heavy 4-layer shadow on repeated shelf cards (`ui-audit` F14). |
| `.cl-card`, `.cl-feat` | `club.css` | `club`, `clubs` | `16px` | `16px` (literal!) | `1px solid var(--c-border)` | Literal `16px` radius breaks Zen 2px skin. |
| `.room-card`, `.team-box` | `lobby.css`, `tournament.css` | `index`, `tournament` | `var(--card-pad)`, `14px 16px` | `var(--card-radius)` | `1px solid var(--c-border)` | Off-scale `14px` padding in `.team-box`. |

---

### 3.11 Modals, Dialogs, Popovers, Sheets & Toasts

| Class(es) | CSS File(s) | Pages | Padding | Radius | Scrim / Border | Issues |
|---|---|---|---|---|---|---|
| `.modal-overlay`, `.modal` | `lobby.css`, `lobby-zen.css`, `tournament.css` | `index`, `tournament` | `20px`–`24px` | `var(--radius-lg)` vs `14px` | `var(--c-scrim)`, `1px solid var(--c-border)` | `lobby-zen.css` overrides radius to literal `14px`. |
| `dialog.cb-sheet` | `club.css` | `club.html` | `20px` | `16px` (literal) | `::backdrop` | Native `<dialog>` with `@starting-style`; good pattern to standardize, but uses literal radius. |
| `.vsheet`, `.rsheet`, `.start-modal` | `rooms-h.css`, `room-arena.css`, `game.css` | `index`, `room`, `tournament-match` | `16px` | `16px` / `var(--radius-lg)` | `var(--c-scrim)` | Three separate bottom-sheet / modal styles. |
| `.rules-pop`, `.rmenu`, `.hq-pop` | `room-arena.css`, `rules-guide.css`, `shell.css` | `room`, `index` | `8px`, `14px 16px` | `14px` (literal!) | `1px solid var(--c-border)` | Literal `14px` radius breaks Zen/Bento skins. |
| `.toast`, `.gtoast`, `.pwa-banner` | `main.css`, `shell.css`, `room-arena.css`, `pwa-banner.css` | All pages | `14px 24px`, `10px 12px` | `9999px`, `var(--radius)`, `var(--radius-lg)`, `14px` | `1px solid var(--c-border)` | Three toast/banner styles with conflicting radii & paddings. |

---

## 4. Baseline Screenshots (`before/`)

Captured in headless Chromium against an isolated temporary SQLite database (`GOMOKU_DB_PATH=/tmp/widget-inv-*.db`, never touching `server/db/gomoku.db`) at **390×844** (mobile) and **1440×900** (desktop) in the default **Arena** skin, both **dark** and **light** modes.

Folder: `features/widget-system/screenshots/before/`  
Naming: `<page>-<width>-arena-<mode>.png`  
Total captured: **78 PNGs** across 20 page views (19 pages × 4 shots: `390` + `1440` × `dark` + `light`, plus 2 shots for `tournament-match` at `390`).

| View | 390 dark | 390 light | 1440 dark | 1440 light | Notes |
|---|---|---|---|---|---|
| `admin` | ✓ | ✓ | ✓ | ✓ | Registered admin user |
| `club` | ✓ | ✓ | ✓ | ✓ | Live club `/c/cau-lac-bo-caro` |
| `clubs` | ✓ | ✓ | ✓ | ✓ | Discover view with created club |
| `diagnostic` | ✓ | ✓ | ✓ | ✓ | Clock diagnostic page |
| `home` | ✓ | ✓ | ✓ | ✓ | Desktop lamp `#424` / mobile hero `#418` |
| `login` | ✓ | ✓ | ✓ | ✓ | Unauthenticated login/register tabs |
| `offline` | ✓ | ✓ | ✓ | ✓ | Standalone inline-styled page |
| `profile` | ✓ | ✓ | ✓ | ✓ | Registered user `/u/widgettest` |
| `puzzle` | ✓ | ✓ | ✓ | ✓ | Solve view |
| `puzzle-editor` | ✓ | ✓ | ✓ | ✓ | `/puzzles/new` |
| `puzzles` | ✓ | ✓ | ✓ | ✓ | Training path `/puzzles` |
| `puzzles-mine` | ✓ | ✓ | ✓ | ✓ | `/puzzles/mine` |
| `rankings` | ✓ | ✓ | ✓ | ✓ | Leaderboard `/rankings.html` |
| `replay` | ✓ | ✓ | ✓ | ✓ | Replay viewer `/replay.html` |
| `room` | ✓ | ✓ | ✓ | ✓ | Game room `/room.html` |
| `rooms` | ✓ | ✓ | ✓ | ✓ | Phòng tab `/#rooms` |
| `settings` | ✓ | ✓ | ✓ | ✓ | Bento settings `/settings.html` |
| `social` | ✓ | ✓ | ✓ | ✓ | Messenger `/social.html` |
| `tournament` | ✓ | ✓ | ✓ | ✓ | Tournaments `/tournament.html` |
| `tournament-match` | ✓ | ✓ | — | — | `1440` timed out without active `?match=` id |
| `oauth-complete` | — | — | — | — | 0 CSS / 0 interactive widgets (redirect helper) |
