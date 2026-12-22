# 2026-12-05 — SEO for public pages: server meta, OG images, index rules
**Related:** #545, #546 · `server/middleware/seo.js` · `features/seo-public-pages/`

## Apply when
Adding or changing `<title>`/`og:*`/canonical/robots/JSON-LD, sitemap entries, or link-preview images.

## Rules (decided for this app)
- Preview bots don't run JS → meta must be in the first HTML. Inject server-side into a marked
  `<head>` block of `server/seo/templates/*.html`; no SSR framework, no headless Chromium (VPS RAM).
- Server meta follows the **same visibility rule as the logged-out API** for that entity; never
  reveal more than a logged-out visitor can see. Missing/hidden → generic meta + `noindex`.
- OG requires `og:title`, `og:type`, `og:image` (absolute https), `og:url` (= canonical).
- JSON-LD only for content visible on the page, built from the same row as the meta.
- Per-entity OG PNG: `sharp` SVG→PNG, disk cache, URL carries a content hash `v` (FB/Zalo cache per URL).
- One canonical form per page (#614, `server/seo/urls.js`): clean paths only; `.html` names 301 to them through
  `HTML_TO_CLEAN`, so a new page needs its entry there. Redirects tied to a flag are `no-store`.
- A missing or logged-out-hidden entity answers 404; a DB error does not.
- Escape every injected value; test with `"><script>` names.
- Two replay sources (`games`, tournament games via `?source=tournament`) — key everything by (source, id).
- Index only pages a logged-out visitor can actually see: check with a logged-out real browser, not
  just the API (tournament page redirects to login → noindex until #547).
- OG card text: measure real width (Pango via `sharp`) before rendering; char-count estimates overflow.
- Host-wide `X-Robots-Tag: noindex` on `dev.play3cr.win` stays (#545).

## Keywords and title pattern (#548, 2026-12-05 — provisional)
Pattern: `<keyword phrase> — Play3CR` (entity: `<name> — <kind keyword> — Play3CR`), title ≤ 60,
description ≤ 160 and contains "cờ caro". Templates: `server/seo/page-meta.js` (`TITLE_SUFFIX`),
static `server/seo/templates/*.html`, i18n keys `*.title` / `seo.title_*`. The served title wins in its own language
(`keepsServerTitle()` in i18n.js); the client only retitles when the reader switched language.

| Page | vi primary (secondary) | en primary (secondary) |
|---|---|---|
| `/`, login | cờ caro online (chơi caro online miễn phí, gomoku, elo) | play gomoku online (caro, five in a row) |
| `/rules` | luật chơi cờ caro (luật gomoku, cách chơi caro) | gomoku rules (caro rules, how to play five in a row) |
| `/guides/caro-rules` | luật caro chặn 2 đầu (caro vs gomoku, swap2) | caro vs gomoku rules (freestyle, standard, swap2) |
| `/guides/renju` | luật renju (nước cấm tam tam 3-3, tứ tứ 4-4, taraguchi-10, yamaguchi) | renju rules (forbidden moves 3-3 4-4 overline, taraguchi-10, yamaguchi) |
| `/guides/wall-portal` | luật wall và portal cờ caro (ô khoá, hố đen) | gomoku wall and portal rules (blocked cells, paired portals) |
| rankings | bảng xếp hạng cờ caro (elo caro) | gomoku rankings (gomoku elo leaderboard) |
| puzzles, puzzle | puzzle cờ caro (bài tập thế cờ caro) | gomoku puzzles (gomoku tactics) |
| clubs, club | hội nhóm cờ caro (clb caro) | gomoku clubs |
| tournament | giải đấu cờ caro (giải caro online) | gomoku tournament |
| `/u/<name>` | `<name>` kỳ thủ cờ caro | `<name>` gomoku player |
| replay (noindex) | ván cờ caro, xem lại ván | gomoku game replay |
Chosen from common query forms, **no volume data**: re-rank with GSC Performance ≈ 2026-12-19 (#616 refined vi `/` title to include `Gomoku, Elo` ≤ 60 chars and added the 4 static bilingual guide pages; GSC Performance review remains pending ≈ 2026-12-19).
Don't promise "chơi với máy" until the engine flag is on. English text only lives on vi URLs today
(localStorage language) → Google saw vi only; `features/seo-i18n/` adds per-language URLs:
- Every page also at `/en/…` (`server/seo/lang.js` `enPrefix()` strips it first, sets `req.lang`).
  Meta language follows the URL; en text in `server/seo/meta-en.js` (= en i18n titles, test-checked).
- Indexable pages: canonical = own-language URL + hreflang vi/en/x-default(→vi); sitemap lists both
  with `xhtml:link` (caps halved to stay < 50 000 URLs). noindex pages: no hreflang.
- Client: `/en` URL wins and is saved; switching language `replaceState`s to the other URL (no reload);
  every `location.pathname` parser must accept `^(?:/en)?`. Trap: nav hrefs in the DOM stay vi
  (rewritten only on click) → crawlers find en pages via the sitemap.
- #615: OG cards follow the page language (`&lang=en`, hashed into `v`; the vi hash is unchanged). The v2 shell shows
  the entity's name + meta description; the page redraws it while loading (`client-v2/src/seed.tsx`), because `render()`
  drops server nodes the first client render doesn't have. The visible other-language link (`.lang-alt`) is only on the
  signed-out landing (guides have their own toggle); on other pages it read as a stray line. /en discovery there =
  hreflang + sitemap; don't re-add it.

## Sources
SKILLS_TREE `knowledge/web-development/items/seo-js-rendering.md`, `seo-structured-data-sharing.md`,
`perf-core-web-vitals.md`; `knowledge/software-architecture/items/apptype-web-frontend.md`.
Lichess: `/game/` disallowed, server OG per page with generated board image.
