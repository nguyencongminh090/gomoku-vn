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
- 2026-12-22, merged 29ef6497: socket-client/session (12) + board.js (8). Obsolete: "tournament page needs no
  redirect" (F642), socket-client.js's own toasts, private-chat `silent`, `room:control` (covered elsewhere).
- 2026-12-22 shared CSS + icons (21): `css-page-guards`, `css-room-guards`, `icons`. Red on current code: #677, #678.
  e2e phone-width: CSS cause pinned, pixels NOT ported. Obsolete, v2 renders no such element:
  room-btn-primary-style, tournament-detail-anchors-css, `.tournament-card`, #home-q / :empty, RoomTabs + double
  load. Every passing case seen red on a scratch copy.
- 2026-12-24 shared modules + i18n (11): `audio-manager`, `avatar-crop`, `rooms-h`, `rules-guide`, `settings-panel`
  (with no-theme-row, a11y names, panel rows of colour mode/skin), `skin-mode`, `i18n-strings`; renju-opening-ui →
  `room-store.test.tsx` + `i18n-strings`. Obsolete: rooms sort select + filter chips (the screen has neither).
  Red on current code: #679.
  Seen red on a scratch copy: whole-module breakage, plus targeted mutations for escaping, in-place patch, stale
  reply, aria names, channel volume, retry, saved skin, cookie order, place click. Not every assertion one by one.
- pwa-install (8): covered by `pwa`, `pwa-banner`, `standalone/tests/pwa-standalone`, `server/tests/v2-root`.
Left: "behaviour not found in v2", § Partly covered, phone-width pixels.
