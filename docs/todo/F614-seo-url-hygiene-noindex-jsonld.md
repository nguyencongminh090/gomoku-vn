# F614 — SEO quick wins: align v2/canonical URLs, missing noindex, robots/sitemap hygiene & JSON-LD
**Status:** ✅ DONE 2026-12-11 — merged to `dev` 1b3c7c0d, on prod 2026-12-11 (not `main`); verified on play3cr.win. GSC sitemap resubmit pending.
**Area:** `server/middleware/seo.js`, `server/seo/{page-meta,meta-en,sitemap-entities}.js`, `server/v2/{seo-head,serve,shell}.js`, `client/{index,social,tournament-match,profile,club}.html`, `client-v2/src/{nav,router,app}.tsx`
**From:** SEO audit 2026-12-11 ("Phân tích SEO." → "okay, TODO")   **Depends:** F545, F546, F548, F599

## Problem
After V2_ROOT (#599), v2 internal links (`/rankings`, `/clubs`, `/login`, `/tournament?id=…`) serve HTTP 200 while canonical/hreflang/sitemap still point to `.html` URLs; `/tournaments` in nav renders `noindex` + home landing when signed out. `social.html`, `tournament-match.html`, bare `/profile`, and generic `/c/:slug` lack `noindex` (or per-club meta). Missing entities return HTTP 200 (soft-404). `/` has no `WebSite`/`Organization` JSON-LD, `Event` JSON-LD lacks `image`, `/login.html` in sitemap cannibalizes `/`, and SPA route changes leave `document.title` stale on static pages.

## Scope
1. Pick one canonical URL form (clean paths recommended with 301 from `.html` when V2_ROOT is on, or keep `.html` consistently) across nav, `router.ts`, `seo-head.js`, `page-meta.js`, `meta-en.js`, `SITEMAP_PATHS`, and `sitemap-entities.js`. Resolve `/tournaments` signed-out route vs nav.
2. Add `<meta name="robots" content="noindex">` to `social.html`, `tournament-match.html`, and bare `/profile` (no `?u=`). For `/c/:slug`, either add per-club server meta + canonical/sitemap (public clubs) or `noindex` until built.
3. Return HTTP 404 (not 200) for missing entities in `seoPage` / `createV2RootPages` while respecting visibility rules.
4. Remove `/login.html` from `SITEMAP_PATHS`; add `Disallow: /socket.io/` and `Disallow: /engine/` to `robots.txt`.
5. Add `WebSite` + `Organization` JSON-LD on `/`, `image` (`ogImageUrl`) on tournament `Event` JSON-LD, and `og:locale:alternate` (`vi_VN` / `en_US`).
6. Sync `document.title` on v2 SPA client-side navigation for static routes in `client-v2/src/app.tsx`.

## Don't
- Don't break `V2_ROOT=false` rollback aliases (`v1AliasRouter`) or existing indexed Vietnamese URLs without 301 redirects.
- Don't expose hidden/private entity existence in 404 vs 200 responses; follow logged-out API visibility.
- Don't add JSON-LD for data not visible on the page.

## Traps
- Changing canonicals from `.html` to clean URLs while `V2_ROOT` might roll back: ensure `.html` 301s only fire under `V2_ROOT=true`, or keep `v1` + `v2` consistent.
- `client/*.html` edits require `node scripts/cache-bust.js --write` (check with `node scripts/cache-bust.js`).
- Keep `shell.js` DOM matching `nav.tsx` / `app.tsx` (`client-v2/tests/shell.test.tsx`).

## Why this way
Fixes crawl-signal split, index bloat, and brand SERP signals with low-risk edits inside existing SEO modules. Cited: `docs/knowledge/seo-public-pages.md`.

## Done when
- `server/tests/seo-baseline.test.js` & `seo-public-pages.test.js` cover canonical/sitemap alignment, new `noindex` pages, 404 on missing entities, `robots.txt`, and JSON-LD.
- `client-v2` tests verify SPA `document.title` updates and shell hydration; `npm test` + `cache-bust` pass.

## Result (2026-12-11)
- Clean paths while `V2_ROOT` is on, `.html` when off: `server/seo/urls.js`. `.html` → clean is 301 + `no-store` (a cached 301 would loop against `v1AliasRouter` after a rollback).
- `/tournaments` signed out: stays noindex and out of the sitemap (no public list to index); nav unchanged.
- `/c/:slug`: noindex, 404 for unknown/hidden. 404 = what the logged-out API hides; a DB error stays 200.
- Verified: `npm test` 7098, client-v2 313 + typecheck, cache-bust OK; headless Chromium on a throwaway DB with V2_ROOT on, then off with the same profile.
- Unchanged: a missing tournament still client-redirects to `/login` (status is now 404). GSC: resubmit the sitemap, recheck canonicals.
