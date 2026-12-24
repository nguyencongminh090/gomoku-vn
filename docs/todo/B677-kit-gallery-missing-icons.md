# B677 — /lab kit gallery names icons the sprite lacks
**Status:** ✅ FIXED 2026-12-24
**Area:** client-v2/src/pages/kit-gallery.tsx
**From:** #672 icon guard, 2026-12-22   **Depends:** —

## Problem
`ph-regular-gear`, `-tag`, `-users`, `-pencil`, `-squares-four` have no `<symbol>` in phosphor-sprite.svg, so they
render blank on /lab. Dev page only.

Also: shell-ui.tsx:152 draws the DM back button with a `←` text glyph (banned by #214).

## Scope
1. Use icons the sprite has, or add the symbols; drop `KNOWN_MISSING` in client-v2/tests/icons.test.ts.
## Done when
- The icon guard passes with no exception list.
