# B667 — Correct puzzle answer graded wrong when it finishes the other end of an open four
**Status:** ✅ FIXED 2026-12-22 — [fix-log](../fix-log/2026-12-22-puzzle-open-four-other-end.md)
**Area:** `server/managers/PuzzleService.js` (`solve` → `forcedWin`), `server/managers/PuzzleVerifier.js`
**From:** verifier probe for `features/puzzle-community`, 2026-12-22   **Depends:** —

## Problem
Stored line `(7,7) (7,10) (7,6)` ends by completing one end of an open four. A solver who enters `(7,7) (7,10) (7,11)`
(the other end, also five) is told it is wrong and loses one of 3 tries. Freestyle, Black (4..6,7) + (7,8) (7,9), White (3,7).

## Scope
1. The verifier returns `verified` at step 2 (`open_four`) and stops; `forcedWin` requires `v.step === moves.length`.
2. Also accept one extra final move when the line is an `open_four` win at the step before and that move completes five.

## Don't
- Don't accept arbitrary moves after the winning step.

## Why this way
More solvers will enter the full line once prompts say "Thắng trong {n} nước". Notes: none.

## Done when
- Regression test: both ends accepted, a non-winning extra move refused, stored line still accepted.
