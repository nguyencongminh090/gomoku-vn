# F595 — v2 SPA: Puzzles pages (browse, play, mine, editor)
**Status:** ✅ DONE 2026-12-10 (branch `feature/595-v2-spa-puzzles` → `dev`); see fix-log 2026-12-10-f595-v2-puzzles
**Area:** `client-v2/src/pages/puzzles*.tsx`, `client-v2/src/router.ts`, `server/v2/shell.js`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F592

## Problem
The four puzzle pages (`puzzles.html`, `puzzle.html`, `puzzles-mine.html`, `puzzle-editor.html`) are not yet ported to `client-v2`.

## Scope
1. Port `puzzles.html` (catalog, filters, difficulty/tags, solve status) and `puzzles-mine.html` (user's created/draft puzzles).
2. Port `puzzle.html` (interactive solve flow, move validation, hints/solution replay) using the imperative board mount.
3. Port `puzzle-editor.html` (board setup, solution tree authoring, validation, publish/edit).
4. Add lazy routes, Vitest tests, and real-browser pass.

## Don't
- Do NOT bundle puzzle-editor code into the main shell chunk (keep it lazy-loaded).

## Traps
- Unsaved edits in `puzzle-editor` should warn before SPA route navigation.
- Board click handlers and coordinate transforms must clean up on unmount.

## Why this way
All four pages share puzzle data types, board setup helpers, and REST endpoints (already Zod-typed in F585).

## Done when
- Parity with all 4 v1 puzzle pages; Vitest + `npm test` + real-browser pass green.

## Result (2026-12-10)
- Ported all 4 puzzle pages into lazy chunks (`puzzles.tsx`, `puzzles_play.tsx`, `puzzles_mine.tsx`, `puzzles_editor.tsx`) sharing `puzzle-kit.ts` (`@v1/js/coords.js`, `@v1/js/puzzle-board.js`, `@v1/css/puzzles.css`); `puzzles_editor` (14.1 kB) stays lazy-loaded and out of the shell chunk.
- Added `registerNavGuard` + `popstate` guard in `router.ts` (plus `beforeunload`) so unsaved edits in `puzzles_editor` warn before SPA route navigation; imperative `BoardRenderer` mounts in play & editor call `destroy()` and drop `resize`/timer listeners on unmount.
- Evidence: Vitest 169/169 (`puzzles.test.tsx`, `shell.test.tsx`, `clock-router.test.ts`), `tsc --noEmit` 0 errors, `vite build` clean (`shell.json` lists all 4 routes), root `npm test` 360/360 suites (6971 tests), Chromium `tools/v2-puzzles-check.js` 28/28 with 0 console errors. Not verified: Firefox/WebKit, phone viewport layout.
