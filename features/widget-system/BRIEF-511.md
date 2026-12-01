# #511 brief — soft / modern widget candidates (2026-12-01)

Complaint: widgets look stiff and classic (hard 1px boxed segmented groups, square brand-filled
selection, plain outline buttons). Goal: one softer, modern widget language on every page.
User decisions (Stage 1): build all three directions; **Zen goes soft too**, so skins differ only by colour
(one radius scale per candidate for all 6 themes).

Page: `features/widget-system/candidates-511.html` (real tokens.css + components.css + platform.css +
puzzles.css, one override layer per candidate under `html[data-cand]`). Screenshots + contrast.json:
`features/widget-system/screenshots/511-candidates/`.

- **A. Tonal track + thumb** (iOS / Material 3 segmented): no borders; groups sit on a faint ink-tinted
  track, the selected option is a lifted surface "thumb" with brand text and a 1.5px brand ring. Pill
  buttons, neutral tonal secondary, filled inputs with a bottom line (M3 filled field). Calmest.
- **B. Separate filter chips** (Material 3 filter chip): no group frame; every option is its own tonal
  pill; selected = brand tint + 1.5px brand ring + ✓. Secondary buttons are brand-tonal. Most "app-like";
  widest rows (phone filters scroll further).
- **C. Soft elevated (clay-lite)**: 14px radius, raised surfaces with a two-layer soft shadow, groups are
  pressed-in tracks, selected = brand gradient + glow + ring. Most tactile.

Knowledge: `docs/knowledge/ui-ux/vstyle-flat-material.md` (A, B: tonal fills, state layers);
`docs/knowledge/ui-ux/vstyle-skeuomorphism-neumorphism.md` (C: clay only with fills clearly different from
the page; never neumorphic low-contrast controls → every selected state carries a ≥3:1 ring cue).

Measured (Chromium, 960px tiles, all 6 themes): A, B, C pass every check (selected-state cue ≥3:1,
text ≥4.5:1, focus ring ≥3:1); all controls ≥44px at 390px. Baseline fails primary-button text on
`.pl` pages (→ #512) and Bento-dark selected fill (2.49:1).

Implementation notes (after the pick): tokens first (`--soft-*` into tokens.css, radius scale per skin
becomes one scale), then components.css; Zen-2px assertions in tests + SPEC.md change; fix #512 first
or candidate colours stay masked by `.pl :where(button){color:inherit}`.
