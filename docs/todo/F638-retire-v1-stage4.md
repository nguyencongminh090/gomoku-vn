# F638 — Retire v1 stage 4: drop V2_ROOT rollback, then delete client/
**Status:** IN PROGRESS — 4a done on feature/retire-v1-4a (uncommitted, not deployed); 4b, 4c open. Owner OK 2026-12-13.
**Area:** server/index.js, server/v2/{serve,seo-head}.js, server/seo/{urls,guides,page-meta}.js, server/config.js, ops/vps/v2-switch.sh, client/, client/tests, ~30 server tests
**From:** user "clean up v1", #634 stage 4   **Depends:** #634, #635, #636 (done)

## Problem
`client/` is NOT only the v1 UI. Server still reads it at runtime: `seo-head.js` and `page-meta.js` use `client/*.html` as
SEO templates (v2 copies v1's `<head>`); `guides.js` reads `client/css/*`; `index.js` serves `client/assets`, `vendor/fonts`,
`vendor/phosphor`, `manifest.webmanifest`, engine pages, `express.static(clientPath)`. Deleting it breaks prod SEO + assets.

## Scope (3 branches, one deploy each)
- 4a ✅ Drop rollback (V2_ROOT/V2_ENABLED flags, v1AliasRouter, cleanUrls/pagePath, v2-switch.sh; v1 page routes in index.js stay until 4b/4c; createV2Router prototype mode left for 4c): `V2_ROOT` always on, remove `v1AliasRouter`, `V1_ALIASES`, `HTML_TO_CLEAN`/`cleanUrls()`, `v2-switch.sh`, v1 routes in index.js.
- 4b Move what v2 still needs out of `client/` (assets, vendor, css used by guides, manifest, SEO page templates) to one new home; repoint server + vite.
- 4c Delete v1 pages, `client/js`, `client/tests` (~158 jsdom), root `vite.config.js`; prune tests with the code.

## Don't
- Don't change page titles/canonicals/noindex Google already knows (seo-head parity).
- Don't skip `node scripts/cache-bust.js --write` for moved assets; no `vite build` on the VPS (push-v2-dist.sh).

## Traps
- Cached v1 pages/PWA service worker (`standalone/sw.js`) may reference old paths.
- e2e, tools, `dev.play3cr.win`, docs/knowledge still cite v1 paths: grep first.

## Done when
- No runtime path under `client/`; `npm test` green; real-browser pass; prod deploy via `vps-deploy`.
