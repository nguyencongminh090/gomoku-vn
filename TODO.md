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
- **#524.** Continuous off-site WAL replication (Litestream-style) `[Model: Opus]` — [detail](docs/todo/F524-continuous-wal-offsite-backup.md)
- **#525.** Graceful drain on deploy: keep live games across restart (L, design first) `[Model: Opus]` — [detail](docs/todo/F525-graceful-drain-deploy.md)
- **#526.** Observability: /healthz, RED metrics, move-latency SLO, alert `[Model: Sonnet]` — [detail](docs/todo/F526-observability-health-slo.md)
- **#528.** Uniform per-socket event rate limit (token bucket) `[Model: Sonnet]` — [detail](docs/todo/F528-socket-event-rate-limit.md)
- **#529.** Secret scanning pre-commit + dependency audit `[Model: Haiku]` — [detail](docs/todo/F529-secret-and-dependency-scanning.md)
- **#532.** capacity-test worker waits for `game:moved` (gone since #522) `[Model: Haiku]` — [detail](docs/todo/B532-capacity-test-stale-moved-event.md)
