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
- **#621.** GSC keyword review after ≈2026-12-19 (split from #616) `[Model: Sonnet]` — [detail](docs/todo/F621-gsc-keyword-review.md)
- **#622.** Retire quick match: phone home, guest flow, lamp, server queue, tests `[Model: Sonnet]` — [detail](docs/todo/F622-retire-quick-match.md)
- **#624.** Sticky nav dead on pages whose body is not `.pl` `[Model: Sonnet]` — [detail](docs/todo/B624-sticky-nav-dead-without-body-pl.md)
- **#625.** First render leaves extra server root nodes in #app `[Model: Opus]` — [detail](docs/todo/B625-preact-root-leftover-ssr-nodes.md)
- **#626.** Desktop home slide 3: five stones as personal progress `[Model: Sonnet]` — [detail](docs/todo/F626-home-five-stones-progress.md)
- **#627.** Desktop home live cards: pulse the newest move `[Model: Sonnet]` — [detail](docs/todo/F627-home-live-thumb-pulse.md)
- **#628.** Repo script for real-app UI shots and measurements `[Model: Sonnet]` — [detail](docs/todo/F628-shoot-home-regression-script.md)
