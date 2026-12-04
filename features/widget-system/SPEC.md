# Play3CR Widget System Specification

Status: **Draft for approval (Phase 2)**  
Date: 2026-12-01  
Inventory baseline: [INVENTORY.md](INVENTORY.md)  
Living gallery: [gallery.html](gallery.html)  
Knowledge grounded in: `ux-design-systems`, `vbase-color`, `vbase-typography`, `vbase-layout-spacing`, `vbase-depth-motion`, `ux-forms-errors`, `a11y-wcag-essentials`, `a11y-aria-keyboard-focus`, `iconography`, `fe-css-architecture`.

---

## 1. Goals & Hard Boundaries

- **One definition per widget role** in a single shared stylesheet (`client/css/components.css`), loaded on every page right after `tokens.css` (and before page CSS).
- **Row alignment by construction:** buttons, inputs, selects, and segmented controls share one control-height scale (**32 / 40 / 48 px**) with `box-sizing: border-box` and matching borders, so any combination placed in the same flex/grid row aligns cleanly.
- **100% token-driven across all 6 themes:** `Arena`, `Zen`, and `Bento` × `dark` and `light`. Zero literal hex/rgba colours or hardcoded radii in widget rules. Since #511 all skins share one control radius scale and the soft chip language; skins differ by colour only.
- **WCAG 2.2 AA built in:** ≥ 4.5:1 normal text, ≥ 3:1 UI component boundaries & tracks, visible `2px` `:focus-visible` ring on every interactive widget, ≥ 44×44 px touch targets on `≤ 860px` viewports, `prefers-reduced-motion: reduce` disables movement.
- **Vietnamese diacritics safe:** self-hosted `Nunito` with `line-height: 1.35` on controls (`1.5` on multiline/body) and no fixed-clipping overflow on text.
- **Content & icon rules:** Phosphor Regular SVG sprite (`16 / 20 / 24 px`, never `< 16px`, no emoji); separate elements/lines for multi-fact metadata (no `A · B · C` middle-dot strings).
- **Locked designs untouched:** `BoardRenderer` / board canvas / stones, desktop Home `#424` (`home-lamp.css`), phone Home `#418` hero CTA & glass "Tạo phòng" button, Rankings LED arena (`--led-*`/`--flap-*`), and mobile room top scoreboard `#413`.

---

## 2. New Tokens for `client/css/tokens.css`

### 2.1 Per-Skin Tokens (defined in all 6 skin blocks)

Added to `:root` (Arena dark), `:root[data-mode="light"]`, `:root[data-skin="zen"]`, `:root[data-skin="zen"][data-mode="light"]`, `:root[data-skin="bento"]`, and `:root[data-skin="bento"][data-mode="light"]` so `client/tests/skin-contrast.test.js`'s full-token-set check stays green and contrast is verified automatically.

| Token | Arena Dark | Arena Light | Zen Dark | Zen Light | Bento Dark | Bento Light | Purpose / Min Contrast |
|---|---|---|---|---|---|---|---|
| `--c-border-strong` | `#7d7a73` | `#736f67` | `#787878` | `#707070` | `#80859c` | `#6d748a` | Resting input/control/track border (≥ 3.4:1 vs bg/surface/surface-2) |
| `--c-focus` | `#8bc34a` | `#3d6418` | `#ececec` | `#1c1c1c` | `#a5a0ff` | `#4338ca` | Focus-visible ring (≥ 6.0:1 vs surface/surface-2) |
| `--c-on-danger` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | Text on `--c-danger-fill` (≥ 5.4:1) |
| `--ctl-r` | `12px` | `12px` | `12px` | `12px` | `12px` | `12px` | Inputs, selects, rows, small media (soft rectangle; never a pill) |
| `--ctl-r-sm` | `8px` | `8px` | `8px` | `8px` | `8px` | `8px` | Checkboxes, compact controls |
| `--ctl-r-pill` | `999px` | `999px` | `999px` | `999px` | `999px` | `999px` | Buttons, chips, segment options, tabs, tags (#511: Zen is soft too) |
| `--ctl-r-card` | `18px` | `18px` | `18px` | `18px` | `18px` | `18px` | Small cards, dialogs, popovers |

> **Light-mode warning badge contrast note (`ui-audit-2026-11-30` F1):** In light mode, `--c-warning` (`#8f5500`) over `--c-warning-bg` composited on white measured 4.26:1. Tightening light-mode `--c-warning` to `#7d4a00` raises it above **5.1:1** on both `--c-surface` and `--c-warning-bg`.

### 2.2 Skin-Independent Widget Scale Tokens (separate `:root` block in `tokens.css`)

```css
:root {
  /* Control height scale — shared by buttons, inputs, selects, segmented controls */
  --ctl-h-sm: 32px;
  --ctl-h-md: 40px;
  --ctl-h-lg: 48px;
  --ctl-h: var(--ctl-h-md);

  /* Horizontal padding (4px scale: 8 / 12 / 16 / 20 / 24) */
  --ctl-px-sm: 12px;
  --ctl-px-md: 16px;
  --ctl-px-lg: 20px;

  /* Borders & focus ring */
  --ctl-bw: 1px;
  --ctl-bw-strong: 1.5px;
  --focus-w: 2px;
  --focus-offset: 2px;

  /* Typography inside controls */
  --lh-ctl: 1.35;
  --lh-body: 1.5;

  /* Motion (DESIGN.md) */
  --dur-fast: 140ms;
  --dur-base: 240ms;
  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1);
}

@media (max-width: 860px) {
  :root {
    --ctl-h-sm: 40px;
    --ctl-h-md: 44px;   /* ≥ 44px touch target on phones/tablets */
    --ctl-h-lg: 48px;
  }
}
```

---

## 3. Shared Component Specifications (11 Roles)

Canonical prefix: `.ui-*`. Existing page/JS/test classes are preserved as aliases in `components.css` (see Section 5) so no selector breaks.

### 3.0 #511 soft filter-chip language (BRIEF-511.md, option B, picked 2026-12-01)
Borderless tonal pills. Fills are opaque: `color-mix(in srgb, <src> <pct>, var(--c-surface))`.
- Neutral fill: `--c-ink` at `--ctl-fill-pct` (dark 10%, light 7%); hover `--ctl-fill-hover-pct` (16% / 12%).
- Brand tint: `--c-brand-text` at `--ctl-tint-pct` (18% / 12%); hover `--ctl-tint-hover-pct` (26% / 19%).
- Selected chip / segment option: brand tint + `inset 0 0 0 var(--ctl-ring-w) var(--c-brand-text)` ring (the ≥3:1 cue)
  + decorative `content: "✓" / ""`; weight 800. Tabs: brand tint + the same ring, no ✓.
- Percent tokens only live on `:root`; colours are mixed at the element, so a page that remaps `--c-*` (diag) still works.
- Deliberate exception: `.sub-tabs__btn` keeps tournament.css's underline.

### 3.1 Buttons (`.ui-btn`)
- **Variants (all `border-radius: var(--ctl-r-pill)`, border `1px solid transparent`):**
  - default `.ui-btn` (alias `.pbtn`, `.mbtn`, `.mtbtn`, `.vbtn`, `.gset-btn`, `.diag-btn`): brand tint fill, `--c-brand-text` text.
  - `.ui-btn--primary`: fill `--c-brand`, text `--c-on-brand`; hover `--c-brand-dark`. Max **one** primary per screen/dialog.
  - `.ui-btn--secondary` / `.mtbtn--quiet` / `.diag-btn--quiet`: neutral fill, `--c-ink` text.
  - `.ui-btn--ghost`: transparent, `--c-ink-2`; hover neutral fill.
  - `.ui-btn--danger`: fill `--c-danger-fill`, text `--c-on-danger`; `.ui-btn--danger-quiet` / `.pbtn--danger` / `.mtbtn--danger`: `--c-error` 12% into surface, `--c-error` text.
  - `.ui-btn--icon`: square (`width = min-height = var(--ctl-h-*)`, `padding: 0`), centered 20px SVG icon, mandatory `aria-label`. On `≤ 860px`, minimum `44×44px`.
- **Sizes:** `.ui-btn--sm` (`32px`, `--text-xs`/`13px`), default `md` (`40px`, `--text-sm`), `.ui-btn--lg` (`48px`, `--text-md`). Font weight `700`, `line-height: var(--lh-ctl)`, `gap: 8px`.
- **States:**
  - `hover`: fill steps to the hover percentage (`140ms`).
  - `active`: `transform: scale(0.97)` (suppressed under `prefers-reduced-motion`).
  - `focus-visible`: `outline: var(--focus-w) solid var(--c-focus); outline-offset: var(--focus-offset);`.
  - `disabled` (`:disabled`, `[aria-disabled="true"]`): `opacity: 0.45; cursor: not-allowed; pointer-events: none; transform: none;`.
  - `loading` (`.is-loading`, `[aria-busy="true"]`): shows CSS spinner (`16px`, `currentColor`), dims label slightly or keeps width stable, `pointer-events: none`; under `prefers-reduced-motion` spinner stops (static indicator).

### 3.2 Inputs & Textareas (`.ui-input`, `.ui-textarea`, `.ui-field`)
- **Sizes:** `.ui-input--sm` (`32px`), default `md` (`40px`), `.ui-input--lg` (`48px`) — matches `.ui-btn` heights 1:1.
- **Styling:** `background: var(--c-field)`, `color: var(--c-ink)`, `border: 1px solid var(--c-border-strong)`, `border-radius: var(--ctl-r)`, `padding: 0 var(--ctl-px-sm)` (textarea: `padding: 8px 12px; min-height: 88px; line-height: var(--lh-body); resize: vertical`). Placeholder: `--c-ink-3` (≥ 4.5:1).
- **Field wrapper (`.ui-field`):** visible `<label class="ui-label">` (`--text-sm`, weight `700`, sentence case, `6px` above control), optional `.ui-hint` (`--c-ink-2`, `--text-xs`), and `.ui-error-msg` (`--c-error`, `--text-xs`, with icon — never colour alone).
- **States:**
  - `hover`: border shifts toward `--c-ink-2`.
  - `focus-visible` / `focus`: `border-color: var(--c-focus); outline: var(--focus-w) solid var(--c-focus); outline-offset: 1px;`.
  - `disabled` / `readonly`: `background: var(--c-surface-2); color: var(--c-ink-3); opacity: 0.65; cursor: not-allowed;`.
  - `error` (`[aria-invalid="true"]`, `.is-invalid`): `border-color: var(--c-error); background: color-mix(in srgb, var(--c-error-bg) 50%, var(--c-field));` + error message below.
  - `loading` (`.is-loading`): trailing subtle spinner (e.g. search/username check).

### 3.3 Selects (`.ui-select`)
- Native `<select>` with `appearance: none`, sharing exact heights (`32 / 40 / 48 px`), padding (`0 36px 0 12px`), font, radius (`--ctl-r`), border (`--c-border-strong`), and all states (`hover`, `focus-visible`, `disabled`, `error`, `loading`) of `.ui-input`.
- Custom inline SVG chevron (data URI, `currentColor`-matched via `mask-image` or themed stroke) positioned `12px` from the right edge — eliminates classic browser-default dropdown arrows.

### 3.4 Toggles, Switches, Checkboxes & Radios
- **Switch (`.ui-switch`, `<button role="switch" aria-checked>` or `<label><input type="checkbox">`):**
  - Track `44×24px` (touch hit area padded to `44px` tall on `≤ 860px`), radius `--ctl-r-pill`, off = `--c-surface-2` + `1.5px solid var(--c-border-strong)`, on = `--c-brand` + `1.5px solid var(--c-brand)`.
  - Knob `18×18px`, `--c-knob`, translates `20px` in `var(--dur-base) var(--ease-out)` (instant under `prefers-reduced-motion`).
  - States: `hover`, `active`, `focus-visible` (`2px solid var(--c-focus)`), `disabled`, `loading` (`aria-busy`).
- **Checkbox (`.ui-check`) & Radio (`.ui-radio`):**
  - Custom `appearance: none` `20×20px` indicator inside a `≥ 40px` (`44px` mobile) clickable label row.
  - Border `1.5px solid var(--c-border-strong)`, radius `--ctl-r-sm` (checkbox) / `50%` (radio), checked fill `--c-brand` with crisp `--c-on-brand` checkmark/dot.
  - Full `hover`, `focus-visible`, `disabled`, `error` (`[aria-invalid="true"]`) states.

### 3.5 Chips & Tags (`.ui-chip`, `.ui-tag`)
- **Filter/Choice Chip (`.ui-chip`, `.pchip`, `.pz-chip`, `.filter-pill`):** height `md` (`40px`, `44px` on `≤ 860px`), padding `0 16px`,
  pill, no border, neutral fill, `--c-ink` text. Selected (`[aria-pressed|aria-selected="true"]`, `.is-active`): §3.0 recipe.
- **Static Tag (`.ui-tag`):** `24px` min-height, padding `2px 10px`, `--text-xs`, weight `700`, pill, no border, neutral fill / `--c-ink-2`;
  semantic variants `--brand`, `--success`, `--warning`, `--error` (each pair ≥ 4.5:1 in all 6 themes).

### 3.6 Tabs (`.ui-tabs`, `.ui-tab`, `.ptab`, `.vtab`)
- Container: `display: flex; gap: 6px; overflow-x: auto;` (no bottom rule).
- Item: `min-height: var(--ctl-h-md)`, padding `0 16px`, pill, transparent, `--c-ink-2`; hover neutral fill;
  selected (`[aria-selected="true"]`, `.is-active`): brand tint + ring, `--c-brand-text`, weight 800.

### 3.7 Segmented Controls (`.ui-seg`, `.pseg`, `.mseg`, `.gset-segment`, `.paudseg`)
- Container: no frame, `display: inline-flex; flex-wrap: wrap; gap: 8px; align-items: stretch;` height `--ctl-h-sm|md|lg`.
  A container that scrolls (`overflow-x: auto`, puzzles phone) adds `padding: 4px` so the focus ring is not clipped.
- Option: a separate chip (§3.5). Selected (`[aria-pressed|checked|selected="true"]`, `[aria-current="page"]`, `.is-active`): §3.0 recipe.
- Full `hover`, `focus-visible`, `disabled` states.

### 3.8 Badges, Counters & Presence Dots (`.ui-badge`, `.ui-dot`)
- **Counter/Status Badge (`.ui-badge`):** `min-height: 22px`, `min-width: 22px`, `padding: 2px 8px`, `--text-xs` (≥ 12px floor), weight `700`, `font-variant-numeric: tabular-nums`, radius `--ctl-r-pill`. Variants: neutral, `--brand`, `--success`, `--warning`, `--error`.
- **Presence Dot (`.ui-dot`):** `8×8px` circle (`border-radius: 50%`, `box-shadow: 0 0 0 2px var(--c-surface)`), states: `--playing` (`--c-state-playing`), `--waiting` (`--c-state-waiting`), `--idle` (`--c-state-idle`), `--error` (`--c-error`). Always paired with accessible text/title (never colour alone).

### 3.9 Progress Bars (`.ui-progress`)
- Track `.ui-progress`: `height: 8px` (`.ui-progress--lg`: `12px`), `width: 100%`, `background: var(--c-surface-2)`, **`border: 1px solid var(--c-border-strong)`** (guarantees ≥ 3:1 track boundary in all 6 themes, fixing `ui-audit-2026-11-30` F8!), `border-radius: var(--ctl-r-pill)`, `overflow: hidden`.
- Fill `.ui-progress__fill`: `height: 100%`, `background: var(--c-brand)` (variants `--success`, `--warning`, `--error`), smooth width/scale transition `var(--dur-base) var(--ease-out)` (none under reduced motion).
- Indeterminate / loading (`.ui-progress--loading`): subtle animated bar (static 50% striped under reduced motion).
- Multi-segment variant (`.ui-progress--multi`) for profile W/D/L bars.

### 3.10 Small Cards & Tiles (`.ui-card`)
- `background: var(--c-surface)`, `border: 1px solid var(--c-border)`, `border-radius: var(--ctl-r-card)`, `padding: 16px` (`.ui-card--compact`: `12px`, `.ui-card--lg`: `24px` — strictly on 4px scale).
- Elevation: default flat + 1px border (no heavy 4-layer blur on repeated shelf cards, fixing `ui-audit` F14); `.ui-card--raised` uses `var(--shadow)`.
- Interactive card (`.ui-card--interactive`): `hover` shifts border to `--c-border-strong` + `translateY(-2px)` (`prefers-reduced-motion: none`); `focus-visible` shows `2px solid var(--c-focus)` outline.

### 3.11 Modals, Popovers & Toasts (`.ui-modal`, `.ui-popover`, `.ui-toast`)
- **Modal / Dialog — one shell for every family (#543, `features/modal-redesign/`):** `.modal` (class-toggled + JS-built), `.pcrop__dlg`, `dialog.cb-sheet` / `dialog.ui-modal`, `.gset-panel`, `.vsheet__panel`, `.start-modal__card`, `.match-result-card`. Page CSS never repaints the surface (guard: `client/tests/modal-shell.test.js`).
  - Backdrop: `var(--c-scrim)`, no blur.
  - Surface: `--c-surface`, `1px solid var(--c-border)`, `border-radius: var(--ctl-r-modal)` (24px), `var(--shadow-lg)`; no header divider.
  - Header: title 20px w800, sentence case, no tracking + 40px round tonal close (`44px` ≤860px).
  - Body scrolls; `.modal__actions` is `position: sticky; bottom: 0` with a hairline, right-aligned, gap 10px. Buttons 44px pills: confirm = the one `--c-brand` fill, cancel = neutral tonal, danger (`.btn-danger`) = `--c-error-bg` + `--c-error`, never filled.
  - Form rows: labels 13px w700 `--c-ink-2`; inputs/selects 44px `--c-field` + `--c-border-strong`; `.pill-group` choices = the §4 chip recipe (tint + ring + ✓), wrapping, never two-line.
  - ≤860px: bottom sheet (full width, top corners only, 4px grip, 92dvh, safe-area); footer one 48px row, last (primary) button fills it.
  - Motion: rise+fade 240ms (sheet: slide up); reduced motion → 140ms fade. `.start-modal` stays non-blocking over the board.
- **Popover / Menu (`.ui-popover`, `.ui-menu`):**
  - `background: var(--c-surface)`, `border: 1px solid var(--c-border-strong)`, `border-radius: var(--ctl-r)`, `box-shadow: var(--shadow)`, `padding: 8px`.
  - Menu items `.ui-menu__item`: `min-height: 40px` (`44px` mobile), `padding: 0 12px`, `border-radius: var(--ctl-r-sm)`, `hover` `--c-fill`, `focus-visible` ring.
- **Toast (`.ui-toast`):**
  - `background: var(--c-ink)`, `color: var(--c-on-ink)`, `border-radius: var(--ctl-r)`, `padding: 12px 16px`, `box-shadow: var(--shadow)`, semantic accents `--success` / `--warning` / `--error`.

---

## 4. Row Alignment Contract

When controls sit side-by-side (toolbars, filter rows, search + button, input + select + submit):
- Every control uses the **same size tier** (`--ctl-h-sm: 32px`, `--ctl-h-md: 40px`, or `--ctl-h-lg: 48px`).
- All controls use `box-sizing: border-box` and `1px` border (transparent on filled buttons) so computed heights match to the exact pixel (`32.0 / 40.0 / 48.0 px`).
- Labels stack above fields (`gap: 6px`), and horizontal filter rows use `align-items: flex-end` so all controls share one bottom baseline.

---

## 5. Backward-Compatibility Alias Strategy (Phase 3 & 4)

In Phase 3, `client/css/components.css` styles both canonical `.ui-*` classes and existing JS/test-referenced classes so nothing breaks before or during Phase 4 page migration:
- **Buttons:** `.pbtn` (+ `--primary`, `--ghost`, `--danger`, `--sm`), `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-confirm`, `.btn-cancel`, `.mtbtn`, `.mbtn`, `.vbtn`, `.gset-btn`, `.diag-btn`.
- **Inputs/Selects:** `.pform input/select/textarea`, `.psearch input`, `.cb-in`, `.filter-select`, `.setting-select`, `.vselect`, `.diag-input`, `.diag-textarea`.
- **Toggles:** `.pswitch`, `.gset-toggle`, `.rp-switch`.
- **Chips/Tags:** `.pchip`, `.pz-chip`, `.filter-pill`, `.rtag`, `.ptag`, `.pz-tag`.
- **Tabs/Segmented:** `.ptabs`/`.ptab`, `.vtabs`/`.vtab`, `.sub-tabs`/`.sub-tabs__btn`, `.pseg`/`.pseg__opt`, `.paudseg`, `.mseg`/`.mseg__opt`, `.gset-segment`.
- **Badges/Progress/Cards/Modals:** `.pbadge`, `.pz-prog`, `.pcard`, `.ppanel`, `.modal`, `.cb-sheet`, `.toast`.

Before removing or renaming any class in Phase 4, we grep `client/js/**`, `client/tests/**`, `server/**`, and `e2e/**` to confirm zero JS/test selectors depend on it.
