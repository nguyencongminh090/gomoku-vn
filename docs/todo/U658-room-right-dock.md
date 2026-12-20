# U658 — Desktop Room right dock and Focus Mode
**Status:** OPEN. Built on `ui/room-right-dock` 2026-12-21, waiting for the user's live review before merge.
**Area:** client-v2/src/pages/room.tsx, desktop Room CSS, room-extras.tsx, room-keyboard.ts, client-v2/tests, e2e
**From:** [Approved Mock B](../../room-desktop-mockup.html), [plan](../../features/room-right-dock/planning.md), 2026-12-21   **Depends:** —

## Problem
The three-column Room separates the clocks and leaves unused space above and below the board.
Players want a minimalist desktop layout with a collapsible right dock.

## Scope
1. Keep the top nav. Center the square board horizontally in the space left of the dock.
   Use all available height below the nav when width permits, zero outer padding and the selected board background across both gutters.
2. Anchor the dock flush right (640px max, 16px inner spacing on wide screens). Reuse live data.
   Show round, score, time control, paired seats and clocks, actions, Chat/Moves tabs, viewers, settings and input.
3. During play, place › midway down the dock's right edge. Collapse to 112px with only both clocks and ‹.
   Highlight the active clock, preserve low-time warnings, recenter the board and respect reduced motion (220ms otherwise).
4. Restore via ‹ or Esc. Preserve the selected tab and incoming messages/moves. Keep waiting seats accessible.
5. Adapt compact desktops without clipping. Keep phone layout and controls unchanged.

## Don't
- No backend, protocol, timer engine, board renderer, stone or game-rule changes.
- Exclude Mock A, demo data and mockup switching controls.

## Traps
- Seat binds clock updates directly to DOM nodes. Keep both clocks and the board mounted across toggles.
- Preserve modal Esc handling, click accuracy after recentering, and player/spectator permissions.

## Why this way
The approved layout groups both clocks and removes distractions during play. See docs/knowledge/ui-ux/vbase-layout-spacing.md.

## Done when
- Compare live Room with B at 1024×768, 1366×768, 1440×900 and 1920×1080. Verify phone layout separately.
- Cover collapse, restore and tab continuity in jsdom. Run npm test and Playwright against an isolated DB.
- Verify two players and a spectator through seating, ready, play, requests, reconnect, game end and rematch.
- Check Renju opening, time warnings, chat, move history and board clicks before and after collapse.
## Decisions made while building
- The tournament match page shares room-arena.css and keeps its old layout: everything is scoped to `body.room-side` in room-dock.css.
- In Focus Mode a request to answer shows under the clocks. Reopening the dock by itself would move the board under the pointer. One Esc reopens the dock even with the board focused.
- Players get no ‹ › during an opening (they need its choice buttons). A new game starts expanded.
- The score line opens the old crosstable. Bubbles and passing lines show only while the Chat tab is closed.
