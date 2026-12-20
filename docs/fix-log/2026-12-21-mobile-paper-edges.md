# 2026-12-21 02:51 — untracked Fit Paper edge coordinates in phone Rooms
## Prompt
Keep numbers left and letters low with space before the grid. Align the grid top and right.
## Root cause
A shared half-margin crowded two-digit labels. Rounding down every cell left unused width around the SVG.
## Fix
Reserve separate label bands, allow half the outer stroke at the top and right, and snap each grid line to device pixels.
Adjacent cell widths can differ by one device pixel. Keep square logical cells and map taps through the rectangular viewBox.
## Verification
Board pixel and corner tests for 17×17 and 19×19. Chromium screenshots at 320, 390 and 504 px.
Phone centering and backgrounds passed in Chromium, Firefox and WebKit.
