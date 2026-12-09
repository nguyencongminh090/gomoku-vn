# F591 — v2 SPA: full Room parity (Swap2/Renju, chat, sounds, offers, settings)
**Status:** OPEN
**Area:** `client-v2/src/pages/room.tsx`, `client-v2/src/pages/room.css`, `client-v2/src/room-store.ts`, `client-v2/src/clock.ts`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F580 ✅, F586 ✅, F587 ✅, F589 ✅

## Problem
The F580 prototype room covers basic play, presence, view-only takeover, and post-game engine analysis, but omits Swap2/Renju openings, chat input, sounds, score table, room settings/invites/kick, and initiating undo/draw/time requests.

## Scope
1. Port Swap2 and Renju opening flows, forbidden-move indicators, and score/series table to `client-v2` room.
2. Port room chat input, game/notification sounds (single-tab rule per F573), and initiating undo/draw/time requests.
3. Port room settings modal, player invites, kick/seat controls, and spectator list parity with `client/room.html`.
4. Add Vitest coverage for room-store transitions + real-browser pass on Chromium.

## Don't
- Do NOT put board stone/clock animation or Rapfi WASM inside Preact render loops (0 component re-renders per move/clock tick).
- Do NOT change v1 `client/room.html` or break `/diag` clock sync parity (`.claude/rules/diagnostic-page-sync.md`).

## Traps
- Multi-tab view-only tabs must stay read-only for offers/moves/kick until "play here" takeover; only one tab plays sounds.
- Rematch and live rejoin must still dispose any running `EngineManager` and clear stale offers/undo state.

## Why this way
Room is the highest-risk realtime surface; finishing it first establishes the real porting rate before locking the v1 freeze stop date. Ref: `features/v2-architecture/planning.md`.

## Done when
- Full feature parity with `client/room.html` on `feature/v2-spa`, 0 Preact re-renders per move/clock tick, Vitest + `npm test` + real-browser pass green.
