# F594 — v2 SPA: Replay page with post-game engine analysis
**Status:** OPEN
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
