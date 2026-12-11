# F616 — SEO content: bilingual rules/strategy guide pages & GSC keyword review
**Status:** ✅ DONE 2026-12-11 — merged to `dev` (not `main` or prod); GSC Performance review pending ≈2026-12-19.
**Area:** `server/seo/{page-meta,meta-en}.js`, `server/middleware/seo.js`, `server/v2/{shell,seo-head}.js`, `client-v2/src/pages/`, `client-v2/src/i18n/`, `docs/knowledge/seo-public-pages.md`
**From:** SEO audit 2026-12-11 ("Phân tích SEO." → "okay, TODO"); follows F548 GSC check ≈2026-12-19   **Depends:** F614

## Problem
All public routes are app/transactional screens; Play3CR has zero informational pages targeting high-volume queries (`luật chơi cờ caro`, `caro chặn 2 đầu`, `luật renju`, `swap2`, `gomoku rules`, `caro vs gomoku`, plus unique Wall/Portal modes). Meanwhile, vi `/` `<title>` (38 chars) leaves ~20 chars unused (omits `Gomoku`/`Elo`), and F548's keyword table is provisional pending ~2 weeks of GSC Performance data (≈2026-12-19).

## Scope
1. Review GSC Performance report (impressions, CTR, queries) after ~2026-12-19; update `docs/knowledge/seo-public-pages.md` keyword table and refine vi/en `<title>` & descriptions (e.g. include `Gomoku` / `Elo` in vi `/` title ≤ 60 chars).
2. Design and ship crawlable bilingual (`/` & `/en/`) static/shell-rendered rules & how-to-play pages (e.g. `/rules` or `/guides/caro-rules`, `/guides/renju`, `/guides/wall-portal`), with full static HTML content (no JS required), `BreadcrumbList` JSON-LD, `canonical` + `hreflang`, sitemap entries, and CTAs into play & puzzles.
3. Cross-link guide pages from landing/footer and in-game rules references.

## Don't
- Don't promise "chơi với máy" / "play vs AI" until the engine feature flag is publicly enabled (`docs/knowledge/seo-public-pages.md`).
- Don't publish thin/AI-fluff copy; keep guides concise, accurate to Play3CR's actual rule engine (`Caro VN`, `Standard`, `Freestyle`, `Renju`, `Swap2`, `Wall`, `Portal`).

## Traps
- Guide copy must live in static server HTML (not only client JS bundles) so crawlers index full text on first fetch.
- If route structure/design grows beyond a small set of static pages, open `features/seo-content-guides/` first (size L).

## Why this way
Informational search intent ("luật cờ caro", "gomoku rules") has far higher top-of-funnel volume than brand/app queries and naturally converts readers to puzzles and live rooms. Cited: `docs/knowledge/seo-public-pages.md`.

## Done when
- GSC-informed keyword/title updates recorded in `docs/knowledge/seo-public-pages.md` and live in templates.
- Bilingual guide pages render full content without JS, pass `seo-baseline` + `seo-public-pages` tests, appear in `sitemap.xml` with `hreflang`, and pass a real-browser check (vi/en, desktop/phone).

## Done notes (2026-12-11)
- Refined vi `/` `<title>` to `Chơi Cờ Caro Online Miễn Phí (Gomoku, Elo) — Play3CR` (52 chars) and updated `docs/knowledge/seo-public-pages.md` keyword table; the post-2026-12-19 GSC Performance review remains pending (today is 2026-12-11).
- Shipped 4 zero-JS server-rendered bilingual guide pages (`server/seo/guides{,-content}.js`, `client/css/guides.css`): `/rules`, `/guides/caro-rules`, `/guides/renju`, `/guides/wall-portal` (and `/en/...`), each with `BreadcrumbList` JSON-LD, `canonical` + `hreflang`, `sitemap.xml` entries, pure-CSS board diagrams, and CTAs.
- Cross-linked guides from signed-out landing (`shell.js`, `home.tsx`, `client/index.html`), lobby Rules tab (`room-rules-guide.js`), and in-room rules popover (`room-extras.tsx`, `target="_blank"`).
- Verified: `seo-baseline`, `seo-public-pages`, `client-v2` vitest (`shell.test.tsx`), full `npm test`, and Playwright real-browser check on temp DB (no-JS + desktop 1280×800 / phone 390×844, vi/en, dark/light, 0 console/HTTP errors, 0 overflow).
