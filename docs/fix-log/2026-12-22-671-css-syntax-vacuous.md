# 2026-12-22 17:34 — #671 css-syntax test could never fail
## Prompt
"do #673 #671"
## Root cause
Vitest 5 gives a test `''` for a CSS import, also with `?raw`, so `postcss.parse` ran on empty strings.
## Fix
`css-syntax.test.ts` reads `ALL_SHEETS` with a new `raw()` in `css-sheets.ts` (comments kept; `source()` uses it). Branch fix/671-673-css-syntax-sprite-url.
## Verification
A stray `}` in `shared/css/game.css` turned that sheet's test red; restored, green.
