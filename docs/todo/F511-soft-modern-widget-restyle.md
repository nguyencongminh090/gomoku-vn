# F511 — Soft modern widget restyle (replace current boxed segmented look)
**Status:** ✅ DONE 2026-12-01 (uncommitted on ui/widget-system) — option B, see Result
**Area:** client/css/components.css (shared widget layer), client/css/tokens.css (--ctl-* tokens), features/widget-system/SPEC.md + gallery.html; page CSS only where it overrides shared widgets
**From:** user report 2026-12-01 (after ui/widget-system review fixes)   **Depends:** ui/widget-system branch (not merged to dev)

## Problem
User: "…widget hiện tại… trông khá cứng và classic. Tôi muốn đồng bộ widget sang kiểu hiện đại và soft hơn…"
Evidence: screenshots/511-puzzles-filters-user-2026-12-01.png: boxed 1px `.mseg` groups, outline buttons.

## Scope
1. `design-workflow`: brief, 2–3 candidates across 6 skin×mode, user picks one.
2. Tokens first, then components.css rules. One widget language everywhere.
3. Cover buttons (primary/tonal/quiet/outline), segmented controls, chips, inputs/selects, tabs.
4. Measure in real Chromium, phone + desktop × 6 themes (recipe: memory reference-visual-check-technique).

## Don't
- Don't touch `--board-*`.
- Don't drop the 44px phone touch-target floor, AA contrast, the ≥3:1 focus ring, or the select chevron.
- Don't build before the user picks; don't reintroduce per-page widget variants.

## Traps
- `background:` shorthand in page CSS erases chevrons; `--shadow` is `none` in Zen; main.css `:focus-visible !important`
  sets the ring; `.mseg` keeps `align-items: stretch`; `:root` colour tokens don't follow body.diag's remap (use % tokens).

## Result (2026-12-01, user picked B)
tokens.css: one radius scale for all skins (12/8/999/18) + `--ctl-{fill,tint}[-hover]-pct`, `--ctl-ring-w`. components.css: §1/§4–§6
borderless opaque tonal pills; selected = tint + brand ring + ✓. Page overrides aligned (platform, settings-panel, rooms-h, replay
speed thumb dropped, rankings, club, shell, lobby, lobby-zen, puzzles). Exception: `.sub-tabs__btn` keeps tournament's underline.
Tests: 6 new in widget-system-css-regressions; rankings + #504 tests moved to the shared layer; npm test 5417 green.
Real browser (real511.js, own server :3101 + temp DB), 6 themes × desktop/phone: lobby, #rooms, #tournaments, settings,
puzzles, editor, mine, social, clubs list, rankings, diag. 0 controls <44px on phone; every selected chip/segment/tab ring ≥3:1.
NOT rendered: club HQ (/c/<id>), replay speed, settings #appearance (hash → #profile), gear settings panel, admin tabs/ri-seg,
zen quick-match chips, room (no id → lobby), tournament.html (redirect/timeout). Left: #513, #514 (pre-existing).
Candidates: candidates-511.html (gallery.html copies tokens; marked superseded).
## Why this way
Token-first on the shared layer reaches every page at once. Rejected: puzzles-only restyle (forks the language).
Knowledge: vstyle-flat-material.md, vstyle-skeuomorphism-neumorphism.md (cited in BRIEF-511.md).

## Done when
- User approved a candidate; all shared widgets follow it on every page in 6 themes; npm test passes;
  real-browser screenshots in features/widget-system/screenshots/511-real.
