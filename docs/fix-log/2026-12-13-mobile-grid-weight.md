# 2026-12-13 10:37 — Mobile board grid weight
## Prompt
“Bàn cờ trên điện thoại bị nét quá đậm (lưới quá đậm)”
## Root cause
At 390 CSS px and DPR 3 the 19×19 grid used 3 device pixels per 59-pixel cell, roughly twice the relative weight of a desktop grid.
## Fix
In BoardRenderer, target 0.5 CSS px for compact layouts (≤768 px), rounded to whole device pixels with a minimum of one. Keep the double border, colours and desktop weights.
## Verification
Eight new cases failed before. All 70 grid tests and 4,711 Jest tests passed. Cache hashes verified.
Chromium mobile emulation at 390 px showed uniform interiors for both themes (1 device px at DPR 2 and 2.625, 2 at DPR 3). At 2.625 the paper right border had one solid and one blended pixel, both solid at 392 px. No physical phone test.
