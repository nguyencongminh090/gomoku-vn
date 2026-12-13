# 2026-12-13 15:14 — #641 Flow Tabs light mode
## Prompt
"okay, implement light" and "on mobile homepage, consider color palete also"
## Root cause
The SVG, labels and flat fallback used fixed dark-mode colors in both modes.
## Fix
Style the glass layers and controls from the active skin in light mode.
On mobile home, reuse the photo layout's cream, amber and brown tokens.
## Verification
Reproduced the fixed dark fill before the change. All five Flow Tabs Chromium tests pass,
including the mode toggle, home-to-rooms transition, three skins and flat fallback.
Build and cache checks passed. Jest passed 4711 tests with a worker exit warning. Vitest passed 469.
