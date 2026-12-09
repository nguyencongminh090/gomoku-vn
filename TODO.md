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
- **#581.** Zod boundaries + checkJs: lobby, match & remaining room sockets `[Model: Sonnet]` — [detail](docs/todo/F581-zod-sockets-lobby-room-match.md)
- **#582.** Zod boundaries + checkJs: game, chat, engine & tournament sockets `[Model: Sonnet]` — [detail](docs/todo/F582-zod-sockets-game-chat-engine-tournament.md)
- **#583.** Zod boundaries + checkJs: REST auth, profile, games & core routes `[Model: Sonnet]` — [detail](docs/todo/F583-zod-rest-auth-profile-core.md)
- **#584.** Zod boundaries + checkJs: REST social routes (friends, dm, challenges, invites, notifications) `[Model: Sonnet]` — [detail](docs/todo/F584-zod-rest-social.md)
- **#585.** Zod boundaries + checkJs: REST clubs, puzzles & admin routes `[Model: Sonnet]` — [detail](docs/todo/F585-zod-rest-clubs-puzzles-admin.md)
- **#586.** Server must learn the page type when an SPA changes route `[Model: Sonnet]` — [detail](docs/todo/F586-attachment-page-follows-spa-route.md)
- **#587.** EngineHost: cancel a running start(), give the lease back on dispose `[Model: Sonnet]` — [detail](docs/todo/F587-enginehost-cancel-and-release.md)
- **#588.** Flaky multi-tab.test.js online_patch cases under full `npm test` `[Model: Sonnet]` — [detail](docs/todo/B588-flaky-multi-tab-online-patch.md)
- **#589.** v2: rankings LCP no worse than v1 (static shell in the HTML) `[Model: Sonnet]` — [detail](docs/todo/F589-v2-rankings-lcp-static-shell.md)
- **#590.** v2 engine-access: single global authorizer + purpose-blind lease sweep `[Model: Sonnet]` — [detail](docs/todo/B590-v2-engine-authorizer-purpose-blind.md)
