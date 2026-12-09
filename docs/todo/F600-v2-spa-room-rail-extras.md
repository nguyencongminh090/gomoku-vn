# F600 — v2 SPA: room rail extras left out of F591 (moves list, reactions, rules guide, QR, match end, phone dock)
**Status:** OPEN
**Area:** `client-v2/src/pages/room.tsx`, `client-v2/src/pages/room.css`, `client-v2/src/room-store.ts` (branch `feature/v2-spa`)
**From:** F591 result 2026-12-09 (items of `client/room.html` outside F591 Scope)   **Depends:** F591

## Problem
F591 ported play, openings, requests, chat, sounds, scores, settings, invites and kick. `client/room.html` also has:
the moves tab (#216), 👏 reactions (`room:react`, RoomStage #368), the rules guide (`room-rules-guide.js`), the QR
invite modal, the quick-match/series end screen ("Về trang chủ", `match_end.*`, #365) and the phone dock layout (#368).

## Scope
1. Moves tab (pairs per line, newest highlighted) without re-rendering a component per move (write it like the clock).
2. 👏 reactions send/receive; rules guide; QR modal; match-end home button for `matchmade` rooms.
3. Phone layout (≤ 768 px) per `docs/knowledge/ui-ux/` and the platform-direction invariants.
4. Vitest + real-browser pass (extend `tools/v2-room-check.js`).

## Don't
- Do NOT edit `client/` (frozen, F571 step 4); reuse its modules through `client-v2/src/room-kit.ts`.

## Done when
- With F591, nothing of `client/room.html` is missing in v2; 0 component renders per move/tick still holds.
