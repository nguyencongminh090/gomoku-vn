# F594 — v2 SPA: Replay page with post-game engine analysis
**Status:** ✅ DONE 2026-12-09, code 06da1b68 on feature/v2-spa (not pushed); see fix-log 2026-12-09-f594
**Area:** `client-v2/src/pages/replay.tsx`, `client-v2/src/router.ts`, `server/v2/shell.js`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F591

## Problem
`replay.html` has not been ported to `client-v2`.

## Scope
1. Port `replay.html`: game loader (`/api/games/:id`), imperative board mount, move list/tree navigation, playback controls, keyboard shortcuts, and share/export actions.
2. Wire `EngineManager` + `EnginePanel` for on-demand position analysis (disposing lease and workers on route leave per F587).
3. Add Vitest tests + real-browser pass (including route-leave cleanup).

## Don't
- Do NOT create Rapfi workers directly in components; use `EngineManager`.
- Do NOT render board stones through Preact state loops.

## Traps
- Engine lease must be denied cleanly if the user has a live human game open in another tab (`ENGINE_IN_LIVE_GAME`).
- Navigating between two replay IDs must cancel/reset in-flight analysis and stale results (`gameId` scoping).

## Why this way
Reuses the room's imperative board and `EngineManager` directly while keeping replay bundle lazy-loaded.

## Done when
- Parity with `replay.html`, clean engine dispose on route change/game switch, Vitest + real-browser pass green.

## Result (2026-12-09)
- Ported `replay.html` into lazy `pages/replay.tsx` + `pages/replay.css` + typed `move-tree.ts` (reusing v1 `BoardRenderer` imperatively, `@v1/js/replay-core.js`, `@v1/css/replay.css`, `gvn_replay_analysis` / `gvn_replay_speed` / `gomoku_click_mode` keys).
- Wired `EnginePanel` + `EngineManager` with ply forwarding (`runEngine(gameId, takeover, ply)`), `history.replaceState` `?move=N` sync (preserves active engine while stepping), and automatic route-leave / game-switch disposal. Profile game links now route into v2 Replay.
- Evidence: Vitest 145/145 (new `replay.test.tsx`, `shell.test.tsx` replay node-identity cases, `clock-router.test.ts`), `tsc --noEmit` 0 errors, `vite build` clean (`replay` chunk 23 KB JS / 13 KB CSS), root `npm test` 360 suites / 6966 tests green, Chromium `tools/v2-replay-check.js` 28/28 (real 7-thread Rapfi WASM at ply 3, route leave & game switch = 0 leases / 0 workers, `ENGINE_IN_LIVE_GAME` denial = 0 leases, 0 console errors). Not verified: Firefox/WebKit, phone viewport layout, tournament replay live DB row.
