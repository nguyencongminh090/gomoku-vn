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
- **#676.** `home.test` "Create room modal…" fails under full-suite load `[Model: Sonnet]` — [detail](docs/todo/B676-home-create-modal-test-flaky.md)
- **#679.** Rooms "Xem thêm" stays disabled after a tab switch `[Model: Sonnet]` — [detail](docs/todo/B679-rooms-load-more-stuck.md)
- **#683.** Room entry overlay lost the slow-network hint and the fade-out `[Model: Sonnet]` — [detail](docs/todo/B683-entry-overlay-slow-hint.md)
- **#684.** v2 does not preload the Nunito font `[Model: Sonnet]` — [detail](docs/todo/B684-nunito-preload.md)
- **#685.** Tournament Manage menu does not close on an outside tap `[Model: Sonnet]` — [detail](docs/todo/B685-manage-menu-outside-tap.md)
- **#686.** A bare `?ready=` link no longer focuses the check-in button `[Model: Sonnet]` — [detail](docs/todo/B686-ready-link-focus.md)
- **#687.** Tournament games pages: no gap for long runs, unnamed step buttons `[Model: Sonnet]` — [detail](docs/todo/B687-games-pagination.md)
- **#688.** Bracket tabs ignore arrow keys `[Model: Sonnet]` — [detail](docs/todo/B688-bracket-tab-arrows.md)
- **#689.** Live-game rows lost the round, board and game number `[Model: Sonnet]` — [detail](docs/todo/B689-live-row-meta.md)
- **#690.** Time dialog error does not move focus to the empty field `[Model: Sonnet]` — [detail](docs/todo/B690-time-error-focus.md)
- **#691.** My path lost the "next round waits" and "last round" steps `[Model: Sonnet]` — [detail](docs/todo/B691-path-next-steps.md)
- **#692.** Escape on the room rules popover loses keyboard focus `[Model: Sonnet]` — [detail](docs/todo/B692-rules-popover-focus.md)
- **#693.** Tournament register button stays busy when the server never answers `[Model: Sonnet]` — [detail](docs/todo/B693-register-stays-busy.md)
- **#694.** Tournament undo toast does not wait for pointer or focus `[Model: Sonnet]` — [detail](docs/todo/B694-undo-toast-pause.md)
- **#695.** v2 never asks for desktop-notification permission `[Model: Sonnet]` — [detail](docs/todo/B695-notification-permission.md)
- **#696.** Settings floating back button cannot be dragged `[Model: Sonnet]` — [detail](docs/todo/B696-settings-back-drag.md)
- **#697.** Room invite on the social notifications view has no Accept / Decline `[Model: Sonnet]` — [detail](docs/todo/B697-social-invite-actions.md)
- **#698.** Challenge does not show the Elo stake or its other terms `[Model: Sonnet]` — [detail](docs/todo/B698-challenge-terms.md)
- **#699.** Club chat: phones cannot edit, report or delete a message `[Model: Sonnet]` — [detail](docs/todo/B699-club-message-actions-phone.md)
- **#700.** Club poll sheet lost the v1 editing and validation `[Model: Sonnet]` — [detail](docs/todo/B700-club-poll-sheet.md)
- **#701.** Club poll: a late tick repaints over my vote `[Model: Sonnet]` — [detail](docs/todo/B701-club-poll-stale-tick.md)
- **#702.** Club chat: edit mode survives when the edited message is deleted `[Model: Sonnet]` — [detail](docs/todo/B702-club-edit-removed-row.md)
- **#703.** Club chat: @all / @officers does not mark the message row `[Model: Sonnet]` — [detail](docs/todo/B703-club-group-mention-row.md)
- **#704.** Tab title keeps the old language after a language switch `[Model: Sonnet]` — [detail](docs/todo/B704-title-language-switch.md)
- **#705.** Club chat: deleting my own message uses the "someone else" title `[Model: Sonnet]` — [detail](docs/todo/B705-club-own-delete-title.md)
- **#706.** Club invite suggestions show no @username `[Model: Sonnet]` — [detail](docs/todo/B706-club-invite-suggestion-username.md)
