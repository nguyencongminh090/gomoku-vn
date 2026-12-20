# 2026-12-21 02:40 — untracked Center the phone Room board
## Prompt
Center the board vertically, match its background and trim coordinate padding.
## Root cause
The swipe area took all spare height. The sticky shell used the page colour and both themes reserved the same label margin.
## Fix
Balance the swipe area with a flex spacer, reuse the board colour and remove the redundant grip. Keep swipe and dock access.
Refit phone Room edge labels on preference changes. Stone can use the half-cell inset while Paper needs space for two digits.
## Verification
Board pixel grid and corner hit tests. Phone layout and live clocks passed on Chromium, Firefox and WebKit.
