# 2026-11-29 20:12 — Puzzle shelf clips card shadows
## Prompt
“Fix issue about shadow in Puzzles page” (screenshot of a solved card).
## Root cause
The shelf's horizontal scrollport clipped the shared card shadow at its 2 px side and 10 px bottom padding.
## Fix
Give `.pz-strip` room for the shadow and focus ring, and align the snap inset with the new padding. Refresh stylesheet hashes.
## Verification
The Jest regression failed before the CSS fix. All 5,401 tests and the cache-busting check passed. Chromium checked shelf gutters, keyboard focus and horizontal scrolling at 390 px and 1280 px using a static fixture.
