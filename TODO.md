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
- **#599.** v2 SPA: PC build artifact, VPS deploy/rollback & full cutover `[Model: Opus]` — [detail](docs/todo/F599-v2-spa-build-deploy-cutover.md)
- **#602.** v2 at `/`: blockers before V2_ROOT on in production (landing h1, PWA, beacon, Google popup) `[Model: Opus]` — [detail](docs/todo/F602-v2-root-flip-blockers.md)
- **#604.** v2 SPA: UI layout the same as v1 (blocks the V2_ROOT flip) `[Model: Sonnet]` — [detail](docs/todo/F604-v2-spa-layout-parity-v1.md)
- **#600.** v2 SPA: room rail extras (moves list, reactions, rules guide, QR, match end, phone dock) `[Model: Sonnet]` — [detail](docs/todo/F600-v2-spa-room-rail-extras.md)
- **#605.** Offline page retry button blocked by CSP (inline onclick) `[Model: Sonnet]` — [detail](docs/todo/B605-offline-retry-blocked-by-csp.md)
