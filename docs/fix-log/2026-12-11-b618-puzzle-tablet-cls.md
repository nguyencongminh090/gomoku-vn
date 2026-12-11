# 2026-12-11 16:28 — #618 /puzzle/:id tablet layout shift

## Prompt
"do #618".

## Root cause
Same as #617, outside its breakpoint: the board mounts after first paint into an empty host, so the side
panel jumps. At 769–860px (single column, not compact) `resize()` sizes by
`min(host width, innerHeight - 130 - 16)`, so #617's plain square did not apply.

## Fix
- `client/css/puzzles.css`: at 769–860px the solve page host (`.pz-solve > .pz-solve__board`, not the editor's) is a square
  capped at `max-height: calc(100dvh - 146px)` (`vh` fallback).
- Board code and puzzle rules untouched. Branch `fix/puzzle-tablet-cls` off dev; `?v=` rewritten.
- Limit: 146px assumes the board top at 130px; if the header above grows, short landscape screens in this
  band get a board larger by the same amount.

## Verification
- CSS contract in `client/tests/puzzle-solve-page.test.js` (failed before). `npm test` 7110/7110, v2 323/323.
- Headless Chromium, temp DB, puzzle API delayed 2.5 s, signed out. CLS before → after: 800×1100 0.591,
  769×1024 0.623, 860×1180 0.564, 820×600 0.788, 860×700 0.812 → all 0. Signed in (800×1100, 820×600,
  860×700): 0. Board sizes identical; 390×844, 768×1024, 1280×900 unchanged. Real tablet not checked.
