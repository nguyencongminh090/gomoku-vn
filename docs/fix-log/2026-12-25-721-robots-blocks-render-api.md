# 2026-12-25 08:35 — #721 robots.txt blocked the reads public pages render from (Search Console soft 404)
## Prompt
"do #721"
## Root cause
`Disallow: /api/` also stops Google's renderer. The live test of `/en/rankings` showed `/api/rankings?category=freestyle&context=1`
"blocked by robots.txt", the page drew "Could not load the rankings." and Google answered Soft 404. Simulated on the other public
pages, puzzles, puzzle and profile drew a load error the same way. (A first live test failed all 12 resources: transient, cause unknown; a rerun loaded them.) `/en/clubs` live test: Soft 404 too.
Sitemap "Couldn't fetch": no cause on our side found, its live test passes. `/index.html` had no `HTML_TO_CLEAN` entry.
## Fix
`server/middleware/seo.js`: `Allow` for the logged-out reads (`RENDER_API`); `X-Robots-Tag: noindex` on `/api/*`.
`server/seo/urls.js`: `/index.html` 301s to `/` (also `/en/`). `/tournaments` stays noindex: signed out it is the landing, a copy of `/`.
## Verification
Tests in `seo-baseline` and `v2-root`; `npm test` 5039 passed; e2e session-eviction, topnav-minimal-mobile, websocket-first-transport
6/6 (chromium, isolated server); client-v2 vitest 1801 passed, build OK. Production pages loaded with old vs new rules blocking requests: errors gone, 0 blocked.
Not verified: Google itself, until deploy.
