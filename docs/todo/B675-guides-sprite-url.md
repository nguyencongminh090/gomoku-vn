# B675 — SEO guide pages name the sprite without ?v=
**Status:** ✅ FIXED 2026-12-22 — `?v=` in guides.js, hashed by cache-bust.js
**Area:** server/seo/guides.js, scripts/cache-bust.js, client-v2/tests/sprite-url-versioned.test.ts
**From:** found during #673, 2026-12-22   **Depends:** #673

## Problem
`server/seo/guides.js` `icon()` links `phosphor-sprite.svg` bare while `/assets/*` is immutable for a year.

## Scope
1. Add `?v=` to that URL and list the file in `cache-bust.js` `sourceFiles()`.
2. Add the file to the #673 guard's `files`.

## Done when
- The guard is seen red on the bare URL, then green; `node scripts/cache-bust.js` prints OK.
