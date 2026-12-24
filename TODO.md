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
- **#695.** v2 never asks for desktop-notification permission `[Model: Sonnet]` — [detail](docs/todo/B695-notification-permission.md)
- **#699.** Club chat: phones cannot edit, report or delete a message `[Model: Sonnet]` — [detail](docs/todo/B699-club-message-actions-phone.md)
- **#707.** Tournament time dialog loses the typed time on a live update `[Model: Sonnet]` — [detail](docs/todo/B707-time-dialog-reset.md)
- **#708.** Club chat: an edit to a message past the first 200 loaded can be lost `[Model: Sonnet]` — [detail](docs/todo/B708-club-chat-edit-past-200.md)
- **#709.** Club invite: the suggestion list reopens after a pick `[Model: Sonnet]` — [detail](docs/todo/B709-club-invite-suggest-reopens.md)
- **#710.** My path lost its closing rows (withdrawn, final rank, eliminated, grand final) `[Model: Sonnet]` — [detail](docs/todo/B710-path-end-rows.md)
- **#711.** Room rules opened from the ≡ menu by keyboard may drop the focus `[Model: Sonnet]` — [detail](docs/todo/B711-menu-rules-focus.md)
- **#712.** Create-tournament dialog errors do not move focus to the field `[Model: Sonnet]` — [detail](docs/todo/B712-create-tournament-error-focus.md)
- **#713.** Challenge toast shows no clock or rule toggles `[Model: Sonnet]` — [detail](docs/todo/B713-challenge-toast-terms.md)
- **#714.** Test "a schedule conflict is told…" fails when run alone `[Model: Sonnet]` — [detail](docs/todo/B714-schedule-conflict-test-order.md)
