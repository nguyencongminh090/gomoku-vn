# 2026-12-07 — #565b Renju opening ended on swap2_place: clock slots never remapped
## Prompt
"commit and merge to dev" (follow-up of #565: remapClockForOpening only ran on swap2_choice done).
## Root cause
A Renju opening (Yamaguchi etc.) ends on the picked 5th stone, i.e. in the `tmatch:swap2_place` handler, not `swap2_choice`. Colours are assigned there but the timer slots were still first/second-mover placeholders, and no timer_sync was emitted when the mover stayed the same.
## Fix
swap2_place: `if (r.done) remapClockForOpening(...)` before refreshOpeningClock; emit timer_sync when `refreshed || r.done`; null-guard the timer.
## Verification
New jest case in TournamentMatchHandler.test.js (fails without the fix); file 85/85 green.
