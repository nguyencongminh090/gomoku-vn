# B721 — GSC: sitemap never read, `/en/clubs` and `/en/rankings` are soft 404
**Status:** ✅ CLOSED 2026-12-25: fix on prod, `/en/clubs` indexed; `/en/rankings` and sitemap Success NOT met, moved to #723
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
- Done 2026-12-25: purged `/robots.txt` at Cloudflare; GSC fetched it (252 bytes, 09:04); `/en/rankings`, `/en/clubs` live tests
  "available to Google" with data rendered; indexing requested for both.
- Recheck in a few days: both pages indexed; sitemap status and last-read (still "Couldn't fetch" after the 12-25 resubmit;
  URL Inspection of `/en/rankings` said Sitemaps: "Temporary processing error").
- Sitemap still failing with no last-read: check whether Google ever requested `/sitemap.xml` (GSC → Settings → Crawl stats, or CF/origin
  logs) before touching code. No request = Google side; non-200 or challenge = a lead at Cloudflare/origin.
- GSC 2026-12-25 ~20:10: `/en/clubs` indexed. `/en/rankings` still Soft 404 from the 11:35 crawl (after the 09:00 deploy), but
  its live test renders the full table with all resources loaded (a live test does not judge soft 404). Recheck after a later crawl.
- Live test of `sitemap.xml` passes, so Google's IPs reach it. Crawl stats (data to 12-23) show no XML file type. Sitemap still
  "Couldn't fetch". Prod has no `LOG_HTTP`. If it stays so, try submitting a new sitemap URL (owner's go).
- Then scope 6 (keyword review).
- ~20:15, owner's go: indexing requested again for `/en/rankings`; submitted `sitemap.xml?v=2`. Rest is #723.
