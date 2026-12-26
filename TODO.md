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
- **#646.** Clean up the Accuracy Check panel: no " · " joins, less text, no Run button in the result view `[Model: Opus]` — [detail](docs/todo/U646-accuracy-panel-ui.md)
- **#647.** VPS kit follow-ups: cloudflared http2, restore without the old box, rebuild #415 direct route `[Model: Sonnet]` — [detail](docs/todo/F647-vps-rebuild-followups.md)
- **#734.** Resume tickets let a session reconnect forever on one Turnstile pass `[Model: Opus]` — [detail](docs/todo/B734-resume-ticket-challenge-age.md)
- **#732.** In-app requests over the fast direct route: pick an option `[Model: Opus]` — [detail](docs/todo/F732-rest-over-live-socket.md)
- **#723.** GSC recheck: `/en/rankings` soft 404 and sitemap never read, waiting on Google `[Model: Sonnet]` — [detail](docs/todo/B723-gsc-recheck.md)
- **#657.** Show typical peak hours on Home only `[Model: Sonnet]` — [detail](docs/todo/F657-home-peak-hours.md)
