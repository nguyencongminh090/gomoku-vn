# F548 — SEO keyword design (Vietnamese + English)
**Status:** ✅ DONE 2026-12-05 — scope 1–4 on prod (ebffc413); prod /en/ English title + hreflang vi/en/x-default verified. Keyword table is provisional: re-rank with GSC Performance ≈2026-12-19 (follow-up, not tracked open)
**Area:** `server/seo/page-meta.js`, `client/*.html` static `<title>`/description, `server/seo/sitemap-entities.js`, `client/js/i18n.js`, `server/seo/lang.js`, `server/seo/meta-en.js`, client path parsers; design `features/seo-i18n/`
**From:** user 2026-12-05 after GSC setup: "Open TODO for keywords design, not only Vietnamese, also English."   **Depends:** F546

## Problem
Prod titles carry no search keyword: `Play3CR — Sảnh`, `Play3CR — Puzzle`, `Play3CR — <name>`…
Keywords sit only in descriptions ("Caro trực tuyến", "puzzle Caro"). Missing: "cờ caro online",
"caro online miễn phí", "gomoku", "chơi với máy"; nothing in English at all ("gomoku online",
"five in a row", "play gomoku free"). Site is vi/en via client i18n, but the language lives in
`localStorage` (`i18n.js:4740`) on the same URL → Googlebot only ever sees Vietnamese.

## Scope
1. Keyword research per page (vi + en): pick 1 primary + 2–3 secondary terms each for `/`, rankings,
   puzzles, puzzle/<id>, clubs, club, tournament(s), `/u/<name>`, replay. Use GSC Performance data
   (live since 2026-12-05) once it has ~2 weeks of queries. Record the table here or in a knowledge note.
2. Decide how English pages get their own URL (required for any English ranking): options
   `?lang=en`, `/en/…` prefix, or `en.` subdomain; plus `hreflang` vi/en/x-default + per-language
   canonical + sitemap `xhtml:link` alternates. → size L, needs a `features/seo-i18n/` design pass.
3. Rewrite title/description templates: keyword first, brand last (`Chơi Cờ Caro Online miễn phí — Play3CR`),
   ≤ 60 / ≤ 160 chars, Vietnamese with diacritics; English equivalents.
4. Server-render meta in the requested language (page-meta.js) so it matches the visible text.

## Don't
- No `<meta name="keywords">` (ignored by Google); no keyword stuffing or hidden text.
- Don't change existing Vietnamese URLs (they are indexed); English is additive.
- Don't add GA4 (decided 2026-12-05: not needed).

## Traps
- Language chosen only client-side → server meta and visible text disagree for English users; Google
  sees cloaking-like mismatch. Meta language must follow the URL, not localStorage.
- `/u/<name>` titles are user text — keep `clean()` escaping/length caps from F546.

## Why this way
Title is the strongest on-page signal; URL-per-language is Google's documented requirement for
multilingual indexing (hreflang). Knowledge: `docs/knowledge/seo-public-pages.md`.

## Done when
- Every public page has keyword-led vi title/description; English versions on their own URLs with hreflang.
- `server/tests/seo-public-pages.test.js` covers both languages + hreflang; GSC URL Inspection on 1 vi + 1 en URL.
