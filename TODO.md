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
- **#550.** Round Robin: open schedule (no rounds, unlimited concurrent scheduling) `[Model: Opus]` — [detail](docs/todo/F550-round-robin-open-schedule.md)
- **#553.** Open RR: end-date double no-show replays past the end `[Model: Sonnet]` — [detail](docs/todo/F553-rr-open-end-date-replay-overrun.md)
- **#552.** Home my-matches shows finished pairings, no InProgress label `[Model: Sonnet]` — [detail](docs/todo/B552-home-my-matches-terminal-states.md)
- **#554.** Open RR: no-show at agreed time decided only at end date `[Model: Opus]` — [detail](docs/todo/F554-rr-open-agreed-time-no-show.md)
- **#555.** Tournament check-in never expires; stale one starts a game `[Model: Opus]` — [detail](docs/todo/B555-checkin-never-expires.md)
