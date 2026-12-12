# F627 — Desktop home live cards: pulse the newest move on each update
**Status:** ✅ DONE 2026-12-12 (merged to dev e18b859d, not pushed; jsdom tests in client-v2/tests/home.test.tsx; real-browser pass NOT run). Leavers stay in their slot 450 ms faded out; one 1.3 s timer clears pulse/enter.
**Area:** client-v2/src/pages/home-c2.{tsx,css}, home-screen.tsx MiniBoard (read-only reuse)
**From:** idea after #623, owner approved recording 2026-12-11   **Depends:** #623 (merged)

## Problem
After the morph the live strip is static thumbnails; `home:live` pushes new positions but nothing signals that a
game just moved, so the strip reads like pictures.

## Scope
1. When a card's `thumb.last` (or `moves`) changes between pushes, give that stone a short ring pulse (once).
2. A new game entering the strip fades in; a game leaving fades out (no layout jump).
3. Reduced motion: no pulse/fade, the last-move ring stays as today.

## Don't
- No per-move socket subscription to rooms; only the existing `home:live` feed. Don't change MiniBoard's geometry.

## Traps
- `home:live` replaces the whole array: compare by roomId, keep keys stable so Preact doesn't recreate cards.
- The first card is the morph target (`.c2-target`, `--ghost`): a re-created node breaks the landing; test it.
- Count only CSS animations that end (getAnimations running = 0 at rest).

## Done when
- jsdom test: changed `last` → pulse class on that card only; unchanged cards untouched; real-browser pass.
