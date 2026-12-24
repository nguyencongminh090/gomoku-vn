# 2026-12-24 12:00 — #677 /lab gallery icons and DM back glyph

## Prompt
"Do #677"

## Root cause
kit-gallery.tsx named gear, tag, users, pencil, squares-four; the sprite has no such symbols, so `<use>` drew nothing.
shell-ui.tsx drew the DM back button's arrow as a `←` text glyph (banned by #214).

## Fix
Gallery uses existing symbols (gear-six, swatches, users-three, pencil-simple, grid-four); no sprite change.
DM back button uses `icon="arrow-left"`. icons.test.ts (from #672): KNOWN_MISSING removed, new `←` guard.

## Verification
Both assertions failed before the fix; icons.test.ts 16/16 after; client build OK. DM drawer and /lab not seen in a browser.
