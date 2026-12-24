# 2026-12-24 14:00 — #684 v2 preloads the Nunito font
## Prompt
"do #684"
## Root cause
The v2 index.html was written without v1's woff2 preload (#263), so the font was found only after style.css had parsed.
## Fix
`client-v2/index.html` preloads nunito-latin; `server/v2/shell.js` adds nunito-vietnamese on vi pages only
(/en/rankings never requests it). No `?v=`: the URL must equal the one in style.css.
## Verification
Guard in page-load-guards plain; vi/en test in v2-root. Gate: cache-bust, typecheck, jest, client build, vitest; homepage +
route-css e2e (chromium). Chromium, 1.6 Mbps / 150 ms / CPU 4x, median of 5, signed out, before -> after (ms):
font start 620-900 -> ~185 everywhere. Font end: phone / 1611 -> 1173; other pages 1316-1510 -> 1084-1345.
LCP: phone / vi 1580 -> 1202, /en/ 1226 -> 1147, rankings and desktop within 80 ms.
Cost, FCP later: /en/ 834 -> 1048, /rankings 750 -> 894, /en/rankings 746 -> 882, desktop / 690 -> 1042; phone / vi 1144 -> 1081.
Gain: fallback-font time (FCP to last font) phone / 470 -> 90, desktop / 820 -> 40, /rankings 660 -> 270 ms. Each font downloads once.
Not run: production (Cloudflare protocol/priorities), real phone, Firefox/WebKit.
