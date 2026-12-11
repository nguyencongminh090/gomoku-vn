# F615 — SEO crawlability: lightweight server HTML summaries in v2 shell, en OG cards & internal links
**Status:** OPEN
**Area:** `server/v2/{shell,serve}.js`, `server/seo/{og-image,page-meta}.js`, `client-v2/src/pages/{home,profile,puzzles_play,tournament,clubs}.tsx`, `client-v2/tests/shell.test.tsx`
**From:** SEO audit 2026-12-11 ("Phân tích SEO." → "okay, TODO")   **Depends:** F614

## Problem
In `server/v2/shell.js`, `/u/:username`, `/puzzle/:id`, `/tournament?id=…`, `/clubs`, and `/c/:slug` fall through to `default: return nav` — zero `<main>`, zero `<h1>`, and zero visible copy before JS executes (Bing, Cốc Cốc, Zalo, AI crawlers see an empty shell; Googlebot waits for Wave-2). On `/en/*` pages, `/og/*.png` cards still render Vietnamese labels (`NGƯỜI CHƠI`, `VÁN ĐẤU`, `ván xếp hạng`). Landing feature cards lack links to `/rankings`, `/puzzles`, `/clubs`, `/tournaments`, and there is no crawlable `<a href>` language switcher in HTML.

## Scope
1. Pass already-loaded `card` data (from `loadCard` in `page-meta.js`, same visibility gate) into `renderShell` to emit a lightweight `<main>` + `<h1>` + key stats/summary for `/u/:username`, `/puzzle/:id`, `/tournament?id=…`, and `<h1>` for `/clubs`, matching the Preact first-render DOM so hydration causes zero layout shift.
2. Add English rendering mode to `server/seo/og-image.js` (e.g. `?lang=en`, folded into `cardVersion` and cache filename) and reference it from `metaFor(..., 'en')`.
3. Link the 4 landing feature cards (`shell.js` `landingHtml` + `home.tsx`) to `/rankings`, `/puzzles`, `/clubs`, `/tournaments`, and add a crawlable `vi ↔ en` `<a href>` link (e.g. footer) matching the current route.

## Don't
- Don't add a full SSR framework or headless browser prerender (VPS RAM budget).
- Don't query DB twice per page load: reuse the `loadCard` result between `seo-head.js` and `shell.js`.
- Don't regress phone landing LCP/CLS (#606, F613).

## Traps
- Preact reuses `#app` nodes only when element tags/order match exactly (`client-v2/tests/shell.test.tsx`); mismatch causes flicker and CLS.
- Entity text injected into `shell.js` must be HTML-escaped (`esc()`) and safe against `$` replacement in `renderShell` (B603).
- OG image cache key must include `lang` so vi and en PNGs never collide on disk or CDN.

## Why this way
Reuses existing `loadCard` and `shell.js` hydration path with minimal CPU/RAM overhead while making public pages readable without JS. Cited: `docs/knowledge/seo-public-pages.md`.

## Done when
- `curl` (no JS) on `/u/<user>`, `/puzzle/<id>`, `/tournament?id=<id>`, `/clubs` returns `<main>` + `<h1>` + entity summary matching `<head>` meta.
- `/og/profile/<user>.png?lang=en&v=…` renders English labels; unit tests + `client-v2/tests/shell.test.tsx` + `npm test` pass.
- Real-browser pass confirms zero hydration flicker / CLS on desktop + phone in vi & en.
