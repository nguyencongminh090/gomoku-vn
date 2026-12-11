# 2026-12-11 17:55 — F620 tournament match kept the picked cell on a click-mode change
## Prompt
Quick on-screen 1 tap / 2 taps switch in rooms on phones; found while adding it.
## Root cause
`tmatch-store.ts` `onClickMode` only set `board.clickMode`; casual rooms also call `clearPending()`, so a cell
picked in 2-tap mode stayed pending in a tournament match.
## Fix
Same handler as `room-store.ts` (reads `getClickMode()`, then `clearPending()`).
## Verification
`client-v2/tests/tournament-match.test.tsx` "#620 phone click-mode switch" (kept). Vitest 325/325.
