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
- **#607.** Hourly WAL checkpoint blocks the event loop up to 85 ms `[Model: Sonnet]` — [detail](docs/todo/B607-wal-checkpoint-stalls-event-loop.md)
- **#621.** GSC keyword review after ≈2026-12-19 (split from #616) `[Model: Sonnet]` — [detail](docs/todo/F621-gsc-keyword-review.md)
- **#636.** Retire v1 stage 3: port/drop diagnostic, oauth-complete, offline pages `[Model: Opus]` — [detail](docs/todo/F636-v1-only-pages-diag-oauth-offline.md)
- **#637.** Conformance test: v2 room clock (clock.ts) calls timer-sync-core `[Model: Sonnet]` — [detail](docs/todo/F637-v2-clock-timer-sync-conformance.md)
