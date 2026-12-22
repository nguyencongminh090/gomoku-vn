# B672 — Port the remaining v1 guards whose subject still ships
**Status:** OPEN
**Area:** client-v2/tests
**From:** #670 inventory, 2026-12-22   **Depends:** #670

## Problem
Tests for files that still ship were deleted by ba638961 and have no, or only partial, replacement. Names:
docs/todo/B670-deleted-tests.md § Partly covered and § Keep. The sprite gap is #673.

## Scope
1. One group per session: socket-client first (reconnect paths), then board.js, then CSS, then the rest.
2. Old source: `git show ba638961^:client/tests/<name>.test.js`. Drop cases that need v1 HTML or page scripts.

## Don't
- No product code changes; a red guard on current code becomes its own item.

## Traps
- CSS imports are empty under Vitest: read files with `tests/css-sheets.ts`.

## Done when
- Each kept name is ported, or marked obsolete with a reason; each ported guard seen red once.

## Progress
### socket-client / session (12 of 81) — 2026-12-22, branch fix/672-socket-client-guards
- Ported to `client-v2/tests/socket-client.test.ts`: socket-client-connect-options, -direct-route, -enter-detach, -liveness,
  -on-reconnect, -quiet-banner, -reupgrade, -server-disconnect; session-complete-login; the client-side parts of multi-tab-client.
- Ported to `assigned-match-url.test.ts`: socket-client-match-assigned, multi-tab-client § assignedMatchUrl (F642 URL).
- session-kicked-notice: socket half → socket-client.test.ts, login half → auth-lab.test.tsx. `seatIsQuiet` has no caller in v2: its rule is
  the stores' `quietReconnectOk`, now tested in room-store.test.tsx and tournament-match.test.tsx.
- Obsolete: "tournament page needs no redirect" (F642); socket-client.js's own toasts (v2: tmatch-store toasts the match, the
  banner shows the tab limit); private-chat.js `silent` and game-ui `room:control` (covered elsewhere).
- Seen red: every ported case, by mutating socket-client.js / session.js / login.tsx.
### board.js (8 of 81) — 2026-12-22, same branch
- board-prefs → `board-prefs.test.ts`; -incremental-draw, -optimistic-stone, -renju-forbidden, -viewer-peek →
  `board-renderer.test.ts`; -pinch-zoom, -touch-scroll-page, -touch-scroll-prevention → `board-touch.test.ts`. Loader: `load-board.ts`.
- Nothing obsolete: the <canvas> swap stays (/diag passes a canvas). "look changed between moves" now pins the prefs:
  v1's case passed through the boardprefschange redraw alone.
- Seen red: all 100 tests of the three files, over 46 mutations of board.js.
Left: other shared modules and i18n, shared CSS, "behaviour not found in v2", pwa-install (#674), § Partly covered.
