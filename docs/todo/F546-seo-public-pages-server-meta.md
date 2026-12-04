# F546 — Server-rendered meta + per-page OG image for public pages (replay, profile, puzzle, tournament)
**Status:** OPEN — size L: design in `features/seo-public-pages/` before build
**Area:** `server/index.js` routes `/replay/:id`, `/u/:username`, `/puzzle*`, `/tournament*`; new OG image renderer; `client/*.html` heads
**From:** user "Open TODO for SEO", 2026-12-04   **Depends:** F545

## Problem
Public content (replays, profiles, puzzles, tournaments, rankings) is rendered client-side after JS
fetch; crawlers and link-preview bots see an empty shell with a generic title. Shared links of a
game/player show nothing specific.

## Scope
1. Design decision first (`deep-reasoning`): which pages are public+indexable, privacy (profile opt-out,
   hidden/private replays → `noindex`), and cost on the VPS.
2. Server injects `<title>`, description, `og:*`, canonical into the HTML template per route
   (template string replace on the built file; no framework migration).
3. Per-page OG image (1200×630): board snapshot for replay/puzzle, card for profile/tournament;
   rendered server-side (canvas/SVG→PNG), cached on disk keyed by id + `?v=`.
4. Dynamic `sitemap.xml` for public tournaments/puzzles/profiles (respect privacy flags).
5. JSON-LD where it fits (`WebSite`, `Event` for tournaments, `ProfilePage`/`Person` only if opted-in).

## Don't
- No Next.js/SSR framework switch; no headless-Chromium prerender (RAM on VPS).
- Don't index live rooms or private club content.

## Traps
- Lichess keeps `/game/` disallowed and profiles `noindex` — decide deliberately, don't index everything.
- Escaping: usernames/titles injected into HTML attributes → XSS if not escaped.
- Cache-bust: injected HTML must keep the `?v=` asset hashes from the build.

## Why this way
Google recommends SSR/static rendering over dynamic rendering. Lichess pattern: server OG per
page with generated board image (`/training/export/gif/thumbnail/<id>.gif`). Vercel/@vercel/og
pattern = one image route keyed by id. SKILLS_TREE `knowledge/web-development/items/`: `seo-js-rendering.md`
(SEO only for logged-out pages), `seo-structured-data-sharing.md` (JSON-LD only for visible content),
`perf-core-web-vitals.md` (LCP in first HTML); `knowledge/software-architecture/items/apptype-web-frontend.md`
(hybrid: server/static public pages + CSR app). Add a `docs/knowledge/` note when designing.

## Done when
- `curl` of `/replay/<id>` and `/u/<name>` shows specific title/OG without JS; escaped output tested.
- OG image route tested (status, content-type, cache); FB/Zalo preview checked on prod.
