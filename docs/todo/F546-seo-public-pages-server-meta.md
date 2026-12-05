# F546 — Server-rendered meta + per-page OG image for public pages (replay, profile, puzzle, tournament)
**Status:** ✅ DONE 2026-12-05 — on prod (d6fb7a1a); server meta + OG cards + dynamic sitemap live. FB/Zalo preview not checked by agent (user-side)
**Area:** `server/index.js` routes `/replay/:id`, `/u/:username`, `/puzzle*`, `/tournament*`; new OG image renderer; `client/*.html` heads
**From:** user "Open TODO for SEO", 2026-12-04   **Depends:** F545

## Problem
Public content (replays, profiles, puzzles, tournaments, rankings) is rendered client-side after JS
fetch; crawlers and link-preview bots see an empty shell with a generic title. Shared links of a
game/player show nothing specific.

## Scope
1. Decide indexable pages + privacy (deep-reasoning) — decided, see planning.md Decisions.
2. Server injects title/description/og:*/canonical/robots per route (template replace, no framework).
3. Per-page 1200×630 OG image (server-side SVG→PNG, disk cache keyed by id + `?v=`).
4. Dynamic `sitemap.xml` (privacy flags respected) + JSON-LD where content is visible.

## Don't
- No Next.js/SSR framework switch; no headless-Chromium prerender (RAM on VPS).
- Don't index live rooms or private club content.

## Traps
- Lichess keeps `/game/` disallowed and profiles `noindex` — decide deliberately, don't index everything.
- Escaping: usernames/titles injected into HTML attributes → XSS if not escaped.
- Cache-bust: injected HTML must keep the `?v=` asset hashes from the build.

## Why this way
Preview bots don't run JS; Lichess-style server OG per page. Notes: `docs/knowledge/seo-public-pages.md`.

## Done when
- `curl` of `/replay/<id>` and `/u/<name>` shows specific title/OG without JS; escaped output tested.
- OG image route tested (status, content-type, cache); FB/Zalo preview checked on prod.

## Built (2026-12-05)
`server/seo/{page-meta,og-image,sitemap-entities}.js`; `<!--seo:head-->` block in 4 templates; tests
`server/tests/seo-public-pages.test.js`. Curl + Chromium pass on an isolated server (dev DB copy).
Tournaments noindex (page needs login) → #547. VPS renders cards in DejaVu (no Inter). Unverified: FB/Zalo scrape.
## Reasoning (2026-12-05, deep-reasoning)
Design: `features/seo-public-pages/` (planning.md has options A/B/C, pre-mortem, Q1–Q4).
Rec.: B+C in slices (server meta → `sharp` OG PNG + disk cache → sitemap + JSON-LD): bots never run
JS; `sharp` is already installed. Notes: the knowledge note + its 4 SKILLS_TREE sources.
