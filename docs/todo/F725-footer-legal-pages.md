# F725 — Formal Home footer + terms / privacy / fair-play pages

**Status:** ✅ DONE 2026-12-26: merged to local `dev`; not pushed or deployed. Publishing `/privacy` waits on #726.
**Area:** `client-v2/src/pages/home-still.{tsx,css}`, `home.tsx`, `texts.ts`, `server/seo/{legal-content,guides,guides-content}.js`, `server/middleware/seo.js`
**From:** owner 2026-12-26: "Hãy thiết kế footer chuyên nghiệp, văn phong formal"; contacts and 5 policy defaults approved.

## Problem
The desktop Home footer had only About + rule links; the site had no terms, privacy, fair-play or contact information.

## Scope
- Footer: About, Platform, Rules, Support and legal (3 pages, mail, Facebook), "© year Play3CR, operated by".
- `/terms`, `/privacy`, `/fair-play` + `/en/…`, rendered by the guides renderer (`kind: 'legal'`), in the sitemap.

## Don't
- Don't add legal pages to `GUIDES` (guide tests require diagrams and CTAs).

## Traps
- The privacy text states code values (DM 3 days, club chat 200, fair play 90 days, sessions 7 d / 24 h). Change both together.
- Password accounts have no email, so deletion requests need the username plus an ownership check.

## Done when
- jest `seo-*`, `legal-pages`; vitest `home`; browser pass at 900–1900 px (done 2026-12-26).

## Open
- Phones see no footer, so no link to the legal pages there.
- Account deletion fails today: #726. Blocks publishing `/privacy`.
- Server-log retention is not stated: not checked on the VPS.
