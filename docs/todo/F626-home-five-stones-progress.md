# F626 — Desktop home slide 3: five stones as the visitor's own progress
**Status:** ✅ DONE 2026-12-12, merged to dev 15fdc2d6 (not pushed/prod). Real-browser pass OK (Chromium 1440×900, vi, light+dark; signed out, new member 0/4, partial 2/4, 3/4, 4/4): placements match the data, 0 console errors, no hscroll, slide fits, hollow stone contrast 6.5:1 light / 7.5:1 dark. Unverified: Firefox/WebKit, other widths.
**Area:** client-v2/src/pages/home-c2.{tsx,css}, texts.ts (home2.*), maybe server/routes/home.js (flags only)
**From:** idea after #623, owner approved recording 2026-12-11   **Depends:** #623 (merged)

## Problem
Slide 3 "Còn một nước nữa" shows the same four stones to everyone. It can say where this player stands.

## Scope
1. A stone is "placed" (solid black, as now) when done: Học = solved ≥ 1 puzzle (`learn.solved`), Xếp hạng = has a
   rating in the default category (`/api/rankings/me`), Giải đấu = registered in a tournament (`tournaments[].registered`),
   Hội nhóm = member of a club (`/api/clubs/mine`). Otherwise a hollow stone + a "next step" teaser line.
2. Signed out / guest: all hollow, teasers as today (public numbers).
3. The win line draws only through the placed stones; stone 5 (Vào chơi) unchanged.
4. Mockup first (one static variant in features/home-redesign-v2/), owner picks before code.

## Don't
- No new per-user endpoint unless a flag is missing from existing payloads; no change to the phone home.

## Traps
- `/api/rankings/me` and `/api/clubs/mine` are member-only: never call them for guests (401 = console error).
- Hollow stone contrast ≥ 3:1 against the surface in light and dark.

## Done when
- jsdom tests for each placed/hollow combination; real-browser shots in/out, light/dark; slide fit unchanged.
