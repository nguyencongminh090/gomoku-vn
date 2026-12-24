# 2026-12-24 15:26 — #687 tournament games pages: no gap, unnamed step buttons
## Prompt
"Work through the open TODO items" (#687).
## Root cause
The v2 port of v1's `renderGamesPagination` mapped every page number and dropped the two
`aria-label`s. The i18n keys and the `.tm4-pages__gap` style were still there, unused.
## Fix
`client-v2/src/pages/tournament.tsx`, games pager only: v1's rule (over 7 pages keep first, last,
current ±2; a hidden run is a text `span`) and `tdetail.games_prev` / `games_next` labels.
No shared helper: the other v2 pagers show "x / y". No `shared/` edit, no `?v=` bump. Branch `fix/687-games-pagination`.
## Verification
`tournament-v1-guards.test.tsx`: #687 `test.fails` replaced by first/middle/last/7-page cases and a
step-name test (vi + en dictionaries). Before the fix 4 failed; the 7-page case passed (boundary guard).
Full file and client-v2 build run after the fix. Not verified: real browser, screen reader.
