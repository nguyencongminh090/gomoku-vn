# F604 — v2 SPA: UI layout the same as v1
**Status:** ✅ CLOSED 2026-12-10 — owner approved closing; remaining pixel differences and the v2 Google link, ⚙ tab and DM drawer accepted. Not tried on a real phone. `dev` 516cb826, pushed to origin/dev (not main).
**Area:** `client-v2/src/pages/**`, `client-v2/src/*.css|tsx`, `server/v2/shell.js`, `tools/v2-*-check.js` (branch `feature/v2-spa`)
**From:** user request 2026-12-10: "tôi muốn yêu cầu giống layout UI như v1. Vì giao diện này đã thiết kế tốt."   **Depends:** F600 (room) — blocks the V2_ROOT flip (#602, #599)

## Problem
#571 only asked for feature parity; v2 pages differ in layout from v1 (owner has seen many differences).
Hint, not measured: own `v2-*` classes are concentrated in `home.tsx`, `room.tsx`, `tournament-match.tsx`,
`login.tsx`; other pages already import `@v1/css/*`.

## Scope
1. Screenshot v1 and v2 side by side, every page, desktop + phone (≤ 768 px), signed out + signed in, throwaway DB.
   List the differences per page here (or a linked note); the owner confirms the list.
2. Fix page by page: same DOM structure and class names as `client/*.html` + its JS, reuse `@v1/css/*`,
   delete the `v2-*` rules that replace them. Order: home/lobby, room, tournament match, login, the rest.
3. Update `shell.js` static markup to match (`client-v2/tests/shell.test.tsx`); remove the "Play3CR v2" h1.
4. Re-shoot, compare, owner sign-off.

## Don't
- No redesign: v1 is the reference. Do NOT edit `client/` (frozen).
- Do NOT lose v2 behaviour (persistent shell, multi-thread engine, 0 component renders per move/tick).

## Traps
- v1 CSS is global per page; in an SPA two page sheets stay loaded together: check after in-app navigation, not only on a fresh load.
- v1 `client/` freeze stop date is 2026-12-23 (planning.md).
- 2026-12-10: a concurrent session did #602 points 1+2 (uncommitted in wt-580: `home.tsx`, `home.css`, `shell.js`); wait for its commit. It did not port the landing look: that is scope here.

## Why this way
Owner: v1's design is good. Copying its DOM + CSS beats re-styling `v2-*` rules by eye.

## Done when
- Side-by-side screenshots of every page (desktop + phone) show the same layout, or the owner accepted the difference here.
- Vitest, `npm test` and the `tools/v2-*-check.js` passes stay green.
## Progress
Detail of each session: [diff note](../../features/v2-architecture/F604-layout-diffs.md). Code in `../gomoku-vn-wt-580` (`feature/v2-spa`), committed 7057be40 (not pushed).
- 2026-12-10 step 1: difference list; owner approved A–D, E1–E4 = match v1. Then code through B4 (+ B2, C2–C6, E1–E4). Owner accepted removing replay "Xuất JSON" + engine panel,
  nav "Đo máy", rooms search/state filters, instant create; asked to mimic v1 for ⚙ settings, modals, swipe, iOS lift.
- 2026-12-10 [session 2](../../features/v2-architecture/F604-layout-diffs.md#session-2-2026-12-10): in-app-nav CSS, tmatch ⚙, create + challenge modals.
- 2026-12-10 [session 3](../../features/v2-architecture/F604-layout-diffs.md#session-3-2026-12-10): user card, tab swipe, stage swipe-up, iOS lift.
- 2026-12-10 [session 4](../../features/v2-architecture/F604-layout-diffs.md#session-4-2026-12-10): phone stage swipe-up, club keyboard fold; owner kept the v2 Google link, in-room ⚙ tab, DM drawer.
- 2026-12-10 committed e834cf41, merged into `dev` 516cb826 (not pushed). Closed.
