# B721 — GSC: sitemap never read, `/en/clubs` and `/en/rankings` are soft 404
**Status:** OPEN: scope 3-5 merged to `dev` 2026-12-25 (not deployed); 2 and 6 wait on deploy
**Area:** Search Console, `robots.txt` (`server/middleware/seo.js`), the v2 shell for public pages
**From:** #621 GSC review, 2026-12-25   **Depends:** —

## Problem
- `sitemap.xml`: "Couldn't fetch", no last-read date, submitted 2026-12-05. Live it answers 200 XML (checked from the PC, not as real Googlebot). Cause unknown.
- Google knows about 30 URLs (17 indexed, 13 not); the sitemap lists roughly 200.
- Soft 404 (crawled 12-16): `/en/clubs`, `/en/rankings`.
- `/index.html` answers 200 and is indexed beside `/` (canonical = `/`); it has no `HTML_TO_CLEAN` entry.

## Scope
1. URL Inspection live test on `sitemap.xml`; with the owner's go, resubmit it.
2. URL Inspection live test on `/en/rankings`: rendered HTML and blocked resources.
3. Fix the root cause found, with a regression test.
4. 301 `/index.html` (and `/en/index.html`) to the clean path if nothing depends on it.
5. `/tournaments` and `/en/tournaments` are served `noindex`: decide whether the list page should be indexed.
6. Once the sitemap has been read and non-brand queries show, redo the #621 keyword review.

## Don't
- Don't open all of `/api/` to crawlers on the hypothesis alone.

## Traps
- Confirmed 2026-12-25: `Disallow: /api/` blocked the render data; fixed with `RENDER_API` in `seo.js`.
- Expected, no action: noindex on `/tournament` without an id, `/forum` 404, the `login.html` duplicate (301 already live).

## Done when
- Sitemap status Success; both `/en` pages indexed or the reason recorded.

## Left
- Now, independent of the deploy: resubmit `sitemap.xml` (owner's go). Its URL Inspection live test passed 2026-12-25 (not the sitemap fetcher).
- After deploy, in order: curl live `robots.txt` for the `Allow: /api/…` lines (Cloudflare serves it with max-age=14400; purge that URL if old);
  GSC → Settings → robots.txt report → request recrawl; then live test `/en/rankings`, `/en/clubs` (both Soft 404 before, 12-25) and request indexing.
- `/clubs` renders only two clubs: if it stays soft 404 after that, it is thin content, not blocking.
