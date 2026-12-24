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
- **#621.** GSC keyword review after ≈2026-12-19 (split from #616) `[Model: Sonnet]` — [detail](docs/todo/F621-gsc-keyword-review.md)
- **#657.** Show typical peak hours on Home only `[Model: Sonnet]` — [detail](docs/todo/F657-home-peak-hours.md)
- **#699.** Club chat: phones cannot edit, report or delete a message `[Model: Sonnet]` — [detail](docs/todo/B699-club-message-actions-phone.md)
- **#715.** Create-tournament dialog: the error message is off-screen and the field is not marked visibly `[Model: Sonnet]` — [detail](docs/todo/B715-create-tournament-error-visible.md)
- **#716.** A challenge toast covers the open notification panel `[Model: Sonnet]` — [detail](docs/todo/B716-challenge-toast-covers-bell.md)
- **#717.** Club invite: picking a suggestion loses the focus `[Model: Sonnet]` — [detail](docs/todo/B717-club-invite-pick-focus.md)
