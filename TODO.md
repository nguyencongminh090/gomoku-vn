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
- **#651.** VPS clock 10.8 s behind (UDP 123 blocked): HTTPS time-sync cron live, verify + add to provision.sh `[Model: Sonnet]` — [detail](docs/todo/B651-vps-clock-not-synced.md)
- **#652.** Diagnostic report: half-RTT p90 1 s / p99 2.3 s from the owner PC, find out if it is the network path `[Model: Sonnet]` — [detail](docs/todo/F652-diag-connection-spikes.md)
- **#648.** CI/CD on GitHub Actions: CI, weekly audit, manual deploy `[Model: Opus]` — [detail](docs/todo/F648-ci-cd.md)
- **#646.** Clean up the Accuracy Check panel: no " · " joins, less text, no Run button in the result view `[Model: Opus]` — [detail](docs/todo/U646-accuracy-panel-ui.md)
- **#647.** VPS kit follow-ups: cloudflared http2, restore without the old box, rebuild #415 direct route `[Model: Sonnet]` — [detail](docs/todo/F647-vps-rebuild-followups.md)
- **#640.** v2 component kit (Preact): kit + Settings done, other screens to migrate `[Model: Sonnet]` — [detail](docs/todo/F640-ui-kit.md)
- **#621.** GSC keyword review after ≈2026-12-19 (split from #616) `[Model: Sonnet]` — [detail](docs/todo/F621-gsc-keyword-review.md)
