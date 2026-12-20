# 2026-12-21 02:20 — #658 Solid Stone board background
## Prompt
“Stone style: remove gradient color effect”
## Root cause
The Room gutters use the selected board color. The shared SVG renderer painted
a diagonal gradient over that color on Stone boards, creating visible seams.
## Fix
Remove the board overlay and its definition. Preserve Glossy piece shading.
This follow-up explicitly changes the renderer outside the original U658 layout scope.
## Verification
The board regression test caught the second fill before the fix and passed after.
Chromium sampled #dcb35c at all four corners of the default Stone board.
