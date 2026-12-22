# B673 — Sprite URL in .tsx files has no ?v= while /assets is immutable
**Status:** ✅ FIXED 2026-12-22 — `client-v2/src/sprite.ts`; also `server/v2/shell.js`. SEO guides → #675.
**Area:** client-v2/src (ui-base, pages/home-screen, pages/home-rooms, pages/tournament-match), scripts/cache-bust.js
**From:** found during #670, 2026-12-22   **Depends:** —

## Problem
`server/config/staticCache.js` serves `/assets/*` immutable for a year. Those files name `phosphor-sprite.svg` without
`?v=`, so returning users keep the old sprite after an icon is added (the #212 symptom: empty icon gap).

## Scope
1. One versioned sprite URL used by all four files, kept up to date by `cache-bust.js`.
2. Guard: the old `sprite-url-versioned` test ported to client-v2/src (`git show ba638961^:client/tests/sprite-url-versioned.test.js`).

## Traps
- `cache-bust.js` only rewrites the files it lists; a `.tsx` not listed stays stale.

## Done when
- The guard is seen red on an unversioned URL, then green; `node scripts/cache-bust.js` prints OK.
