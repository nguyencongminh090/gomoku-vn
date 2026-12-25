# B723 — GSC recheck after #721: `/en/rankings` soft 404, sitemap never read
**Status:** OPEN: waiting on Google; recheck from about 2026-12-28
**Area:** Search Console (second Google account in Chrome, `/u/0`); no code unless a lead appears
**From:** #721, closed 2026-12-25 with these two left   **Depends:** Google recrawl

## Problem
- `/en/rankings` was Soft 404 from the 2026-12-25 11:35 crawl; its live test renders the data. Indexing requested ~20:15.
- `sitemap.xml` and `sitemap.xml?v=2` (submitted 2026-12-25): "Couldn't fetch", no last-read. Live test of the file passes.

## Scope
1. URL Inspection of `/en/rankings`: indexed? If still soft 404 with a later crawl, view the crawled page.
2. Sitemaps report: status and last-read of both entries. Once one reads Success, remove the other (owner's go).
3. Sitemap still failing: Crawl stats for an XML request. Prod has no `LOG_HTTP`.
4. After a successful read and non-brand queries show, redo the #621 keyword review.

## Don't
- Don't change `robots.txt` or SEO code without a new finding.

## Done when
- `/en/rankings` indexed or the reason recorded; sitemap Success or the reason recorded.
