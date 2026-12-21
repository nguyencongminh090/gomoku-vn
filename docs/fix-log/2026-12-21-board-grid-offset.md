# 2026-12-21 11:08 — Missing lines on centred SVG boards
## Prompt
“Lỗi sau khi sửa đã ổn định cho mọi kích thước chưa?”
## Root cause
Even with correct DPR, a half-pixel flex offset plus a compensating SVG translation and crispEdges could rasterize a thin rectangle to zero pixels. 11/60 Chromium cases lost lines. Removing translation alone left 1/60.
## Fix
Keep snapped dimensions and let the browser paint fractional coverage instead of rounding edges independently. Drop the translation. A line between pixels can appear softer.
## Verification
Kept screenshot regression tests previously counted 16 horizontal lines at 767×768 and 14 vertical at 770×771. Both now show 20 per axis in Chromium, Firefox and WebKit.
Chromium scan passed 92/92 combinations of 17/19, Paper/Stone and 23 viewport/DPR pairs (320–1280 CSS px, DPR 0.8–3). Local renderer with Room CSS, original hardware untested.
