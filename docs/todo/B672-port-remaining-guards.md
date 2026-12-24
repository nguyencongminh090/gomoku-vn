# B672 — Port the remaining v1 guards whose subject still ships
**Status:** ✅ DONE 2026-12-24 (tests only, branch fix/672-partly-covered-rest, not committed)
**Area:** client-v2/tests   **From:** #670 inventory, 2026-12-22   **Depends:** #670

## Problem
Tests for files that still ship were deleted by ba638961 and have no, or only partial, replacement. Names:
docs/todo/B670-deleted-tests.md § Partly covered and § Keep. The sprite gap is #673.

## Scope
1. One group per session: socket-client first (reconnect paths), then board.js, then CSS, then the rest.
2. Old source: `git show ba638961^:client/tests/<name>.test.js`. Drop cases that need v1 HTML or page scripts.

## Don't / Traps
- No product code changes; a red guard on current code becomes its own item.
- CSS imports are empty under Vitest: read files with `tests/css-sheets.ts`.

## Done when: each kept name ported or obsolete with a reason; each ported guard seen red once.
## Progress
- 12-22 (29ef6497): socket-client/session (12) + board.js (8). Obsolete: tournament redirect (F642),
  socket-client.js's own toasts, private-chat `silent`, `room:control` (covered elsewhere).
- 12-22 CSS + icons (21). Red: #677, #678. e2e phone-width pixels NOT ported. Obsolete (no such element):
  room-btn-primary-style, detail anchors, `.tournament-card`, #home-q, RoomTabs + double load.
- 12-24 shared modules + i18n (11), pwa-install (8, covered). Red: #679. Obsolete: rooms sort + filter chips.
- 12-24 "behaviour not found in v2" (27 names): ported into home, auth-lab, room-store, move-tree, shell-social,
  replay, tournament-match, tournament-v1-guards, page-load-guards. Red: #681–#691. Obsolete: shell presence beat
  (SPA always holds a socket), api-early and login.html script order, online-users modal (`rooms-h.test`),
  `?from=rooms` return (fix-log 12-11), v1 settings wording, detail anchors. Guards seen red by mutation on a
  scratch copy, per behaviour, not per assertion.
- 12-24 § Partly covered, 19 of 30: engine-host, resubscribe-on-reconnect, tournament-detail-* (4; red: #691 open RR
  tail), tournaments-list-m4 (red: #693 #694), room-chat-ack-retry, room-nav-rules (red: #692), room-stage,
  room-ui-card-clocks, ranked-toggle-rating-ui, create-room-modal-mode, challenge-modal, both server-clock files,
  tournament-match-move2, tournament-match-arena. Obsolete: platform-shell-assignment (no presence beat), v1
  markup/CSS-text cases, room.html middle-dot scan, unknown stored room settings (server stores only validated ones),
  engine file cache across leases (bytes dropped now), draft bracket notice (v1 hid the section in a draft), list
  fetch gated on the visible tab (a route now), signed-out `/api/home` (that view is the landing).
- 12-24 last 11 names + phone-width pixels ported. Red (`test.fails`): #695–#706. Obsolete: social page panes,
  polling, result cards, phone cover (shell DM drawer); `?return=` in nav; crown icon; presence beat; rankings
  ticker/dock/flap/opening/LED/scope chips (redesign); v1 phone CSS-text for shell/home; lobby screens/tabs
  script; club rail `/mine` order; native `<dialog>` calls (focus return noted in #699). Seen red by delete-line
  and targeted mutants on a throwaway copy; e2e red with the #426 rule removed.
