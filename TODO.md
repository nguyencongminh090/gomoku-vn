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
- **#559.** Tournament: cancel check-in ("huỷ sẵn sàng") before the opponent checks in `[Model: Sonnet]` — [detail](docs/todo/F559-tournament-unready.md)
- **#561.** Tournament auto-queue mode: server assigns matches, no appointment (RR/Swiss/DE) `[Model: Opus]` — [detail](docs/todo/F561-tournament-auto-queue.md)
- **#562.** Auto-queue assignment on socket-less platform pages via HTTP poll `[Model: Sonnet]` — [detail](docs/todo/F562-auto-queue-socketless-pages.md)
- **#564.** Tournament detail: first render from HTTP in parallel with socket `[Model: Sonnet]` — [detail](docs/todo/F564-tournament-detail-http-first.md)
- **#567.** Tournament grace: only the match page resumes the clock (room #422 parity) `[Model: Sonnet]` — [detail](docs/todo/F567-tmatch-grace-resume-match-page-only.md)
