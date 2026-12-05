# TODO — open items only

Index. One line per item → detail `docs/todo/<CODE>-<slug>.md`. Finished items live one-per-line in
`docs/todo/DONE.md`; the long pre-compaction narratives are frozen in
`docs/archive/TODO-full-2026-10-08.md` (grep it, never read it whole).

Cheap lookups: `node scripts/track.js <N|CODE>` (index line + detail head) · `track.js open` ·
`track.js find <kw>`. Rules + templates: `.claude/rules/tracking-files.md`, `docs/templates/` (approach/traps live in the todo file; `instruction.md` is frozen legacy).

Add: detail file from `docs/templates/todo.md`, then ONE line below:
`- **#N.** title \`[Model: Haiku|Sonnet|Opus]\` — [detail](docs/todo/<CODE>-<slug>.md)`
Finish: in ONE edit, set `**Status:** ✅ DONE|FIXED|CLOSED|VERIFIED` in the detail file and MOVE the
line from here to the top of `docs/todo/DONE.md` prefixed `✅` (one-liner, no narrative — evidence goes
in the detail file / fix-log).

## Open
- **#545.** SEO baseline: robots.txt, sitemap.xml, OG/canonical meta, noindex private pages `[Model: Sonnet]` — [detail](docs/todo/F545-seo-baseline.md)
- **#546.** SEO public pages: server-rendered meta + per-page OG image (replay, profile, puzzle, tournament) `[Model: Opus]` — [detail](docs/todo/F546-seo-public-pages-server-meta.md)
- **#548.** SEO keyword design, Vietnamese + English (title/description, per-language URLs, hreflang) `[Model: Opus]` — [detail](docs/todo/F548-seo-keywords-vi-en.md)
- **#549.** Public landing for logged-out visitors on / and /en/ (Google sees login page) `[Model: Opus]` — [detail](docs/todo/F549-public-landing-logged-out.md)
