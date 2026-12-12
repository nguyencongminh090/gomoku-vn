# F638 — Retire v1 stage 4: drop V2_ROOT rollback, then delete client/
**Status:** ✅ DONE 2026-12-13 — 4a+4b+4c on prod (edbc29ca, origin/dev, not main); client/ deleted. Browser pass: e2e v2 chromium 56 pass / 5 fail, same 5 on pre-4c baseline (#639).
**Area:** server/index.js, server/v2/{serve,seo-head}.js, server/seo/{urls,guides,page-meta}.js, server/config.js, ops/vps/v2-switch.sh, client/, client/tests, ~30 server tests
**From:** user "clean up v1", #634 stage 4   **Depends:** #634, #635, #636 (done)

## Problem
`client/` is NOT only the v1 UI. Server still reads it at runtime: `seo-head.js` and `page-meta.js` use `client/*.html` as
SEO templates (v2 copies v1's `<head>`); `guides.js` reads `client/css/*`; `index.js` serves `client/assets`, `vendor/fonts`,
`vendor/phosphor`, `manifest.webmanifest`, engine pages, `express.static(clientPath)`. Deleting it breaks prod SEO + assets.

## Scope (3 branches, one deploy each)
- 4a ✅ Drop rollback (V2_ROOT/V2_ENABLED flags, v1AliasRouter, cleanUrls/pagePath, v2-switch.sh; v1 page routes in index.js stay until 4b/4c; createV2Router prototype mode left for 4c): `V2_ROOT` always on, remove `v1AliasRouter`, `V1_ALIASES`, `HTML_TO_CLEAN`/`cleanUrls()`, `v2-switch.sh`, v1 routes in index.js.
- 4b ✅ (dev) Moved to `public/` (same URLs, served before `client/`): `assets/`, `vendor/{fonts,phosphor}`, `manifest.webmanifest`, `js/skin-preload.js`, `js/engine/engine.worker.js`, `css/guides.css`. Server/scripts/tools `require` the 6 UMD modules from `client-v2/src/shared/js` (added `renju-openings.js`). Guides CSS now `/shared/css/*`. `cache-bust.js` has a 3rd root (`public/`) + `PUBLIC_MOUNTS`. NOT moved (4c): SEO page templates.
- 4c ✅ (dev branch feature/retire-v1-4c, not merged/deployed) SEO head templates -> server/seo/templates/, client/, v1 routes, createV2Router prototype mode, vite.config.js, earlyHints, ~156 jsdom tests deleted (diag-i18n + pwa ported to standalone/tests); cache-bust root = public/

## Don't
- Don't change page titles/canonicals/noindex Google already knows (seo-head parity).
- Don't skip `node scripts/cache-bust.js --write` for moved assets; no `vite build` on the VPS (push-v2-dist.sh).

## Traps
- Cached v1 pages/PWA service worker (`standalone/sw.js`) may reference old paths.
- e2e, tools, `dev.play3cr.win`, docs/knowledge still cite v1 paths: grep first.

## Done when
- No runtime path under `client/`; `npm test` green; real-browser pass; prod deploy via `vps-deploy`.

## 4c handoff (new session)
Still read from `client/` at runtime: the 17 `client/*.html` files as SEO TEMPLATES (`server/v2/seo-head.js` V1_PAGE,
`server/seo/page-meta.js` staticSeoHtml/renderEntity/seoPage, `server/config/earlyHints.js` index.html, `server/index.js` v1 routes
+ `express.static(clientPath)` + login.html fallback). Plan: (1) move the head/SEO template (only what `seoTags()` + page-meta
need) to `server/seo/templates/`, keep titles/canonicals/noindex byte-identical (v2-root.test.js parity test); (2) drop the v1
routes + static in index.js, `v2.createV2Router` prototype mode (root:false), `vite.config.js` (root v1 build); (3) `git rm -r client/`
incl. ~158 jsdom tests in `client/tests` (prune with the code; port any worth keeping, e.g. i18n key checks that read
`client/js/i18n.js` → `client-v2/src/shared/js/i18n.js`); (4) `scripts/cache-bust.js` ROOT=client goes away (keep public/,
standalone/, client-v2 extras); (5) fix tests that still read `client/` (`rg "client/|'client'" server/tests e2e tools scripts`),
`scripts/gen-pwa-icons.js` + `tools/build-og-image.js` (write to `client/assets` → `public/assets`); (6) docs/knowledge + CLAUDE.md
mention `client/`. Deploy: `vps-deploy` (push-v2-dist from a clean worktree; also copy new `ops/vps/update-gomoku.sh` to the VPS
`~/update-gomoku.sh` and drop `V2_ROOT=true` from the VPS `.env`, no restart needed). Real-browser pass before prod.
