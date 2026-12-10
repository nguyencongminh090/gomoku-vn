# F600 — v2 SPA: room rail extras left out of F591 (moves list, reactions, rules guide, QR, match end, phone dock)
**Status:** ✅ CLOSED 2026-12-10 — owner approved closing without a Firefox pass or a real-phone test; code 062d2a75, 98b54cbd, 7057be40 on `dev` (516cb826)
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

## Result (2026-12-10)
- New `client-v2/src/room-dom.ts`, `room-extras.tsx`: moves tab, 👏, QR, rules of the table + mode badge, bubbles and
  passing lines, match end + auto-ready, phone seats row / dock / bottom sheet / unread badge.
- `room-rules-guide.js` is the lobby's Rules tab and `room.html` does not load it: ported the room's own popover (#376).
- Also ported: score hero / dots / crosstable (#369); on phones the shell's site links hide only mid-game when seated.
- Covered differently: spectator avatar stack → People tab list; 3-per-row move grid → pair list.
- Checks: root npm test 7043, vitest 252, build, `tools/v2-room-check.js` Chromium 46/46, WebKit 45/45 (before the last assert was added). `tournament.test` alone 5/5 with
  and without; `home.test` is flaky without this change too.
- Firefox NOT verified: stops at the two-tab step (20 ok); the old code also stops (16 ok, other line).
- Not checked: real phone, keyboard-open layout, en texts.

## Left out
- Chat faces in the sheet; desktop bubble sits under the seat card (v1 puts it beside), covering a tile for 4 s.

## Check 2026-12-10 (tracking review)
- Both "Left out" points were done by #604 (7057be40): chat faces (`chat-msg__av`, the same `Chat` in the sheet) and
  the desktop bubble beside the seat card. Code read only, not re-run.
- Not verified, accepted by the owner: Firefox pass (the old code also stops at the two-tab step), real phone.
