# F634 — Retire v1 code (inventory first, staged deletion)
**Status:** ✅ CLOSED 2026-12-12 as umbrella on user request. Stage 1 done (dev 1d813c38), stage 2 = #635 done, stage 3 = #636 open, stage 4 (delete `client/`, drop V2_ROOT rollback) NOT done: owner's call, needs its own item.
**Area:** client/ (331 files, ~88k lines), server/v2/serve.js, server/v2/shell.js, server/index.js, server/config.js, server/seo/*, client/tests
**From:** user "dọn dẹp code v1", v2 live at / since 2026-12-10   **Depends:** F599 (rollback window), F631 item 5

## Problem
v1 (`client/`, 20 html pages, 86 js, 28 css) is still served and tested next to v2 (`client-v2/`). Every change is paid twice
(#622, #623). But `client/` is NOT dead: v2 imports it.

## Inventory (measured 2026-12-12)
- **v2 imports v1 via the `@v1` alias** (`client-v2/vite.config.ts:128`, `client-v2/src/v1.ts`): 50 unique modules, 25 js
  (session, socket-client, board, moved-codec, timer-sync-core, renju, replay-core, engine/engine-host, settings-panel, …) + css
  (shell, lobby, room, room-arena, game, platform, tournament, puzzles, settings-panel). v2 also builds its i18n from `client/js/i18n.js`.
  → these must be MOVED (e.g. `client-v2/src/shared/`), never deleted.
- **v1 html pages (20):** admin, club, clubs, diagnostic, index, login, oauth-complete, offline, profile, puzzle-editor, puzzle,
  puzzles-mine, puzzles, rankings, replay, room, settings, social, tournament-match, tournament. v2 has pages for all but
  `diagnostic`, `oauth-complete`, `offline` (served by v1 only, `serve.js:12`).
- **Rollback path:** `V2_ROOT` (config.js, index.js:204-205, server/seo/urls.js, guides.js, page-meta.js, v2/seo-head.js),
  `v1AliasRouter` + `V1_ALIASES` (serve.js:217-230, index.js:285), `HTML_TO_CLEAN` 301s, `v2-switch.sh on|off`.
- **Tests:** 158 client jsdom tests under `client/tests`, `server/tests/v2-root.test.js`, `seo-public-pages.test.js`,
  `vps-v2-deploy-scripts.test.js`.
- **Legacy wire:** v1 `game-ui.js:158` still emits `game:move` when no codec; `tmatch:move`; `auth.token` JWT branch (F631 item 5).

## Scope (staged, each stage its own item/branch)
1. Server legacy wire (F631 item 5): after confirming no client sends `game:move`/`tmatch:move`/`auth.token`.
   ✅ 2026-12-12: only `game:move` was left (the rest predates #634): handler + rate-limit entry dropped; tests, e2e, tools
   moved to `game:move2`; kept test "game:move not registered". v1 never takes its no-codec branch (room.html loads
   moved-codec first), so V2_ROOT-off rollback still works; `client/` untouched. Stale pre-#522 tab: no ack → retry → resync.
   Pre-existing, not fixed: `scripts/shoot-home.js:82` syntax error; 4 tools/e2e still wait for `game:moved` (gone since #522).
2. Move the 25 shared js + css + i18n into `client-v2`, repoint `@v1`; v1 untouched. Biggest, safest prerequisite.
3. Port or drop `diagnostic`, `oauth-complete`, `offline` (check `diagnostic-page-sync` rule: clock work couples to /diag).
4. After ≥1-2 stable weeks (owner's call): drop `V2_ROOT`, `v1AliasRouter`, `v2-switch.sh off`, delete v1 pages + their jsdom tests.

## Don't
- Don't delete `client/` before stage 2: v2 build breaks. F599: no `vite build` on the 2 GB VPS.
- Don't remove rollback (stage 4) without the owner saying so; irreversible in practice.
- Don't touch `client/` in stage 1 → if you do, run `node scripts/cache-bust.js --write`.

## Traps
- `dev.play3cr.win`, e2e and `docs/knowledge` may still reference v1 paths; grep before deleting.
- Cached v1 clients keep sending old events; keep the "ignore" tests (as #622 did).
- Tests count is big: prune tests with the code, not before.

## Done when
- Stage 2 merged and v2 builds without any `@v1` path pointing at `client/`.
- `client/` removed, `npm test` green, real browser pass on prod-like build, prod deploy via `vps-deploy`.
