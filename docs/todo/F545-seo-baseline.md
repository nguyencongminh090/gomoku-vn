# F545 — SEO baseline: robots.txt, sitemap.xml, OG/canonical meta, noindex private pages
**Status:** ✅ DONE 2026-12-05 — on prod (1a5534da→9eb692a7); prod check: robots.txt, sitemap.xml = application/xml, OG/canonical on /, og-default.png 200. FB/Zalo preview not checked by agent (user-side)
**Area:** `server/index.js` (catch-all `app.get('*')`, static), `client/*.html` head, new `client/robots.txt`, sitemap route, `client/img/og-*.png`
**From:** user "Site hiện tại đã thiết kế SEO chưa?" + "Open TODO for SEO", 2026-12-04   **Depends:** —

## Problem
Live check 2026-12-04: `/robots.txt` and `/sitemap.xml` return 200 **text/html (login page)** via the
catch-all. No `og:*`/`twitter:*`, no canonical, no JSON-LD. Description on 6/20 pages only.
Admin/settings/diag pages have no `noindex`. Link shares (Zalo/FB/Discord) show no preview.

## Scope
1. Catch-all: unknown paths that look like files (`*.txt|*.xml|*.png…`) → real 404, not login.html.
2. `robots.txt`: disallow only `/api/` (+ export-like URLs); never block JS/CSS;
   `Sitemap: https://play3cr.win/sitemap.xml`. Private pages are kept out via `noindex` (step 5), not robots.
3. `sitemap.xml` (static first): `/`, `/login.html`, `/rankings.html`, `/puzzles`, `/tournament*` list.
4. Shared head block on public pages: `og:title/description/url/type/image/locale=vi_VN`,
   `twitter:card=summary_large_image`, `<link rel="canonical">`, one 1200×630 site OG image.
5. `noindex` (meta or `X-Robots-Tag` header) on admin, settings, diagnostic, oauth-complete, offline,
   puzzle-editor, puzzles-mine, room (ephemeral).
6. Description on every remaining public page (Vietnamese); then `node scripts/cache-bust.js --write`.

## Don't
- No SSR/prerender of dynamic content (that is #546); no change to auth/redirects of real pages.

## Traps
- Catch-all returns 200 HTML for everything → soft-404s; Google indexes login page under many URLs.
- `dev.play3cr.win` serves the same files → host-based `X-Robots-Tag: noindex` on every response;
  must NOT leak to prod (classic "staging noindex copied to prod").
- noindex + robots Disallow on the same URL = crawler never sees the noindex. Pick one.
- OG crawlers (Zalo/FB) do not run JS: tags must be in the static HTML, absolute URLs.

## Implemented (deviations; refs: SKILLS_TREE `knowledge/web-development/items/seo-*.md`)
`server/middleware/seo.js`: robots/sitemap as routes (static files would be immutable 1 y), `NOINDEX_HOSTS`
(default dev.play3cr.win). Image `client/assets/brand/og-default.png` (`tools/build-og-image.js`, .gitignore
exception). No tournament list page → not in sitemap; `/clubs.html` added. Test `seo-baseline.test.js`.

## Done when
- curl: robots text/plain, sitemap application/xml, `/nope.txt` 404 (verified local 2026-12-04).
- Server test for robots/sitemap/404 + dev-host `X-Robots-Tag` (absent on prod host); jsdom check of head tags on public pages.
- FB Sharing Debugger / Zalo share of `https://play3cr.win/` shows title + image.
