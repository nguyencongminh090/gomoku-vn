# F589 — v2: rankings LCP no worse than v1 (static shell in the HTML)
**Status:** OPEN
**Area:** `client-v2/index.html`, `client-v2/src/main.tsx`, `server/v2/serve.js` (branch `feature/v2-spa`)
**From:** F580 verdict, 2026-12-09   **Depends:** F580 ✅; blocks planning.md step 4 (v1 freeze)

## Problem
Emulated phone, p50 of 9: rankings LCP is 1219 ms cold / 428 ms warm in v2, 872 / 340 ms in v1. v1 has its heading in the HTML; v2 shows nothing until JS and the dictionary have loaded.

## Scope
1. Serve nav + page heading as static HTML per route and language; Preact takes over without a layout shift.
2. Preload the route chunk and the dictionary of the requested language.
## Don't
- Do NOT add full server rendering of the list for this.
## Traps
- The language comes from the URL prefix, then from localStorage (`play3cr_lang`), which the server cannot see.
- Keep COOP/COEP on every response; the CSP applies to inline scripts too.
## Done when
- `tools/v2-measure.js` (9 runs): v2 rankings LCP ≤ v1, cold and warm; rows-in-DOM not slower than 1476 / 654 ms; CLS 0.
