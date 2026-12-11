# B617 — /puzzle/:id on phone shifts (CLS 0.37) when the board mounts
**Status:** ✅ FIXED 2026-12-11 (branch `fix/puzzle-phone-cls`; 769–860px left to #618)
**Area:** `client-v2/src/pages/puzzles_play.tsx`, its CSS
**From:** #615 browser pass, 2026-12-11 (temp DB, 390×844, signed out)   **Depends:** —

## Problem
CLS 0.370 on source `div.pz-solve__side.pz-panel` after the puzzle loads; same with and without the #615
summary, so it predates it. Same visit logs a 401 in the console (signed out; likely
`/api/rankings/me` or `/attempts` — not confirmed).

## Scope
1. Reserve the board's box before it mounts so the side panel does not jump.
2. Identify the 401 and stop the request for signed-out visitors if it is avoidable.
## Don't
- Don't change board rendering or puzzle rules.
## Traps
- Measure with the API delayed (~2.5 s) so the loading state is observed.
## Why this way
Layout reservation is the standard CLS fix.
## Done when
- Phone CLS on `/puzzle/<id>` < 0.1, signed out and signed in.
