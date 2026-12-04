# 2026-12-05 — SEO for public pages: server meta, OG images, index rules
**Related:** #545, #546 · `server/middleware/seo.js` · `features/seo-public-pages/`

## Apply when
Adding or changing `<title>`/`og:*`/canonical/robots/JSON-LD, sitemap entries, or link-preview images.

## Rules (decided for this app)
- Preview bots don't run JS → meta must be in the first HTML. Inject server-side into a marked
  `<head>` block of `client/*.html`; no SSR framework, no headless Chromium (VPS RAM).
- Server meta follows the **same visibility rule as the logged-out API** for that entity; never
  reveal more than a logged-out visitor can see. Missing/hidden → generic meta + `noindex`.
- OG requires `og:title`, `og:type`, `og:image` (absolute https), `og:url` (= canonical).
- JSON-LD only for content visible on the page, built from the same row as the meta.
- Per-entity OG PNG: `sharp` SVG→PNG, disk cache, URL carries a content hash `v` (FB/Zalo cache per URL).
- Escape every injected value; test with `"><script>` names.
- Two replay sources (`games`, tournament games via `?source=tournament`) — key everything by (source, id).
- Index only pages a logged-out visitor can actually see: check with a logged-out real browser, not
  just the API (tournament page redirects to login → noindex until #547).
- OG card text: measure real width (Pango via `sharp`) before rendering; char-count estimates overflow.
- Host-wide `X-Robots-Tag: noindex` on `dev.play3cr.win` stays (#545).

## Sources
SKILLS_TREE `knowledge/web-development/items/seo-js-rendering.md`, `seo-structured-data-sharing.md`,
`perf-core-web-vitals.md`; `knowledge/software-architecture/items/apptype-web-frontend.md`.
Lichess: `/game/` disallowed, server OG per page with generated board image.
