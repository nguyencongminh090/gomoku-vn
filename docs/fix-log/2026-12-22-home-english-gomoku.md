# 2026-12-22 02:24 — #665 English Home game name
## Prompt
“for English, do not use Caro, but Gomoku”
## Root cause
HomeK1 hardcoded Caro between two localized phrases.
## Fix
On fix/home-english-gomoku, HomeK1 reads k1.game from texts.ts. Vietnamese keeps Caro. Cache hashes unchanged.
## Verification
The bilingual shell assertion failed on the old English title. Home and shell passed 72 tests, Jest passed 4,978 with a worker shutdown warning.
Chromium verified both languages in fresh contexts at 861 and 1440 px.
