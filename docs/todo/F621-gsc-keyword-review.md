# F621 — GSC keyword review (split from F616)
**Status:** ✅ CLOSED 2026-12-25: no title change, too little query data; numbers in `docs/knowledge/seo-public-pages.md`, indexing problems → #721
**Area:** `docs/knowledge/seo-public-pages.md`, `server/seo/{page-meta,meta-en}.js`
**From:** F616 scope 1, 2026-12-11   **Depends:** ~2 weeks of GSC Performance data

## Problem
F548's keyword table is provisional; F616 shipped the guide pages and a first vi `/` title without GSC data.

## Scope
1. Read GSC Performance (impressions, CTR, queries), guide pages included.
2. Update the keyword table, then vi/en `<title>` and descriptions where the data says so.

## Don't
- No "play vs AI" wording while the engine flag is off.

## Traps
- The GSC property is on the second Google account in Chrome.

## Why this way
Titles change on query data, not guesses (`docs/knowledge/seo-public-pages.md`).

## Done when
- Table updated with the numbers; any title change live and passing `seo-baseline` + `seo-public-pages`.
