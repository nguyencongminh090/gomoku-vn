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
- **#592.** v2 SPA: Lobby/Home, Login, Rankings full & global DM/notifications shell `[Model: Sonnet]` — [detail](docs/todo/F592-v2-spa-lobby-login-rankings-shell.md)
- **#593.** v2 SPA: Social, Profile & Settings pages `[Model: Sonnet]` — [detail](docs/todo/F593-v2-spa-social-profile-settings.md)
- **#594.** v2 SPA: Replay page with post-game engine analysis `[Model: Sonnet]` — [detail](docs/todo/F594-v2-spa-replay.md)
- **#595.** v2 SPA: Puzzles pages (browse, play, mine, editor) `[Model: Sonnet]` — [detail](docs/todo/F595-v2-spa-puzzles.md)
- **#596.** v2 SPA: Clubs pages (directory & club detail) `[Model: Sonnet]` — [detail](docs/todo/F596-v2-spa-clubs.md)
- **#597.** v2 SPA: Tournament & Tournament Match pages `[Model: Opus]` — [detail](docs/todo/F597-v2-spa-tournament-and-match.md)
- **#598.** v2 SPA: Admin page `[Model: Sonnet]` — [detail](docs/todo/F598-v2-spa-admin.md)
- **#599.** v2 SPA: PC build artifact, VPS deploy/rollback & full cutover `[Model: Opus]` — [detail](docs/todo/F599-v2-spa-build-deploy-cutover.md)
- **#600.** v2 SPA: room rail extras (moves list, reactions, rules guide, QR, match end, phone dock) `[Model: Sonnet]` — [detail](docs/todo/F600-v2-spa-room-rail-extras.md)
