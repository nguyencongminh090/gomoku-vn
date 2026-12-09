# F589 — v2: rankings LCP no worse than v1 (static shell in the HTML)
**Status:** ✅ DONE 2026-12-09 — code 8a1feb22 on feature/v2-spa (not merged to dev, like #580)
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
## Result (2026-12-09)
- `server/v2/shell.js` puts banner + nav + heading of the route into `#app` per language (URL prefix, then the
  `play3cr_lang` cookie that v2's `setLang` now writes; `Vary: Cookie`); route CSS as a stylesheet, route chunk +
  dictionary as modulepreload. Hashed names + texts come from `dist/shell.json` (Vite plugin in `vite.config.ts`).
  No shell.json → plain index.html. The nav's right part (name/login/EN) is left out: it appears whole, no shift.
- Client: `lazyPage()` replaces compat `lazy()` (that one always suspends first and its fallback wiped the shell);
  `main.tsx` awaits texts + the route chunk, then `render()` reuses the static nodes (`tests/shell.test.tsx`).
- Known gap: a language picked in v1 only (localStorage, no cookie) shows the other language's shell text once.
- `tools/v2-measure.js --db exports/vncaro-sim.db`, p50 of 9, two runs (v1 / v2):
  LCP cold 884/667 · 872/661 ms, warm 324/289 · 332/324 ms; rows cold 1200 · 1144 ms, warm 618 · 613 ms; CLS 0.
  Warm LCP margin is small (8 ms in run 2).
