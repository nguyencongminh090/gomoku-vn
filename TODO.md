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
- **#571.** V2 architecture A-lite: SPA + multi-thread engine, keep Express + SQLite (parent) `[Model: Opus]` — [detail](docs/todo/F571-v2-architecture-react-fastify-drizzle-pg.md)
- **#607.** Hourly WAL checkpoint blocks the event loop up to 85 ms `[Model: Sonnet]` — [detail](docs/todo/B607-wal-checkpoint-stalls-event-loop.md)
- **#610.** v2: the phone's Back button leaves a tournament match room `[Model: Sonnet]` — [detail](docs/todo/B610-v2-phone-back-leaves-tournament-match.md)
- **#614.** SEO quick wins: align v2/canonical URLs, missing noindex, robots/sitemap hygiene & JSON-LD `[Model: Sonnet]` — [detail](docs/todo/F614-seo-url-hygiene-noindex-jsonld.md)
- **#615.** SEO crawlability: lightweight server HTML summaries in v2 shell, en OG cards & internal links `[Model: Sonnet]` — [detail](docs/todo/F615-seo-entity-shell-ssr-and-i18n-links.md)
- **#616.** SEO content: bilingual rules/strategy guide pages & GSC keyword review `[Model: Sonnet]` — [detail](docs/todo/F616-seo-rules-guides-content-and-gsc-review.md)
