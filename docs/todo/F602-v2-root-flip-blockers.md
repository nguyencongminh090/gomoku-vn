# F602 — v2 at `/`: blockers before turning V2_ROOT on in production
**Status:** OPEN
**Area:** `client-v2/src/pages/home.tsx`, `server/v2/shell.js`, `client-v2/index.html` (branch `feature/v2-spa`)
**From:** F599 real-browser pass + review (2026-12-10)   **Depends:** F599

## Problem
F599 made the switch and the deploy guard. Things the switch would lose on prod, found in the pass:
1. **Landing / SEO body:** v2 home `<h1>` is the placeholder "Play3CR v2" (home.tsx:945,971; shell.js `home`). v1 `/`
   serves the #549 public landing in the HTML (`<h1 id="pland-title">`, GSC indexing requested). The head is identical
   (F599 seo-head.js); the body and h1 that crawlers see are not.
2. **PWA:** v2 index.html has no `<link rel="manifest">` and does not register `sw.js`: no new installs, no offline page.
3. **Cloudflare Web Analytics beacon** under COEP `require-corp` on every page: unverified (Owner Decision 2:
   the engine wins; then remove the beacon from the CSP/edge, or accept no analytics).
4. **Google login popup / `opener` under COOP same-origin** at `/`: unverified on a real domain.
5. **Edge cache:** v2 HTML is `no-cache` + `Vary: Cookie` (CF ignores Vary). Check no CF cache rule caches HTML
   (cookie language, post-swap stamp). Known cost: `/` loses v1's 30 s edge cache (`EDGE_HTML`) and #410 Early Hints.
6. **Returning users with v1 `sw.js`:** check `crossOriginIsolated` at `/` while the v1 worker controls the page
   (PC: flag off → visit → flag on → reload).

## Scope
1. Owner decides per point: fix in v2 / accept. Then implement the accepted fixes (landing h1 + static landing in the
   shell for signed-out `/`, manifest + SW registration).
2. Real-browser pass on `dev.play3cr.win` with `V2_ROOT=true` (beacon POST, Google login, PWA install, phone).

## Don't
- Do not turn V2_ROOT on in production before this item closes.

## Done when
- Each point fixed or accepted by the owner in writing here; dev.play3cr.win pass recorded.
