# F547 — Tournament detail viewable without login (then index it)
**Status:** ✅ DONE 2026-12-05 on `feature/tournament-public-view`, merged to dev
**Area:** `client/js/tournament-detail*.js`, `server/routes/` (new public read API), `server/seo/page-meta.js`, `server/seo/sitemap-entities.js`
**From:** #546 real-browser pass, 2026-12-05   **Depends:** F546

## Problem
`/tournament.html?id=…` sends logged-out visitors to `login.html`: detail loads only over socket
`tournament:get` (token required). So #546 keeps tournaments `noindex`, out of the sitemap, no JSON-LD;
only the link preview is specific.

## Scope
1. Public read-only REST for one tournament (name, format, status, standings, pairings) — non-club, non-draft only.
2. Page renders read-only from it when logged out (no redirect); live socket only after login.
3. Then flip tournaments to indexable in `page-meta.js` + add them back to the sitemap + `Event` JSON-LD.

## Don't
- Don't expose club-hosted or draft tournaments, or guest ids.

## Traps
- `tournament:get` has no club gating today; the REST route must add it, not copy it.

## Done when
- Logged-out Chromium load shows the tournament; curl shows indexable meta + Event JSON-LD.

## Result
- `GET /api/tournaments/:id/public` (routes/tournamentGames.js): `tournament:detail` shape, every user/guest id
  nulled (entries, organizer, team captain/roster). Gate reads the DB row (club_id, status): the reloaded
  in-memory tournament has no clubId.
- `tournament-detail.js`: no believed session → inert client stub, fetch public API; 404 → login.html.
  `myEntry()` now requires a signed-in user (public userId null === logged-out null → false auto-enter).
- `page-meta.js`: tournaments indexable + `Event` JSON-LD; sitemap lists non-club non-draft (cap 5000).
- Tests: `server/tests/tournament-public-route.test.js`, `client/tests/tournament-detail-public.test.js`,
  `seo-public-pages.test.js` updated. Chromium logged-out pass (desktop+390px): renders, 0 sockets, 0 errors.
