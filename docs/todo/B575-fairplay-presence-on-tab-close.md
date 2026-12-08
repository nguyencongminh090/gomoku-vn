# B575 — Fair-play misses "away" when the visible room tab closes and an away one remains
**Status:** ✅ FIXED 2026-12-08 (fix/fairplay-presence-on-tab-close → dev; 350 suites / 6,323 tests)
**Area:** `server/socket/SocketHandler.js` (disconnect), `server/socket/handlers/DisconnectHandler.js` (`handleDetach`), `server/socket/handlers/RoomHandler.js` (`onPresence`)
**From:** review of F573, 2026-12-08   **Depends:** F573

## Problem
With two tabs on one room, closing or detaching the visible one leaves an away tab. Both paths recompute room presence with `roomManager.setPresence` but skip `fairPlay.onPresence`, which only `RoomHandler.onPresence` calls. In a rated game that away stretch is missing from the staff fair-play summary (#496).

## Scope
1. One helper that recomputes room presence from the user's room tabs, calls `fairPlay.onPresence` on a change, and broadcasts; use it in all three places.

## Don't
- Change what counts as away, or the absence grace (#493, F572).

## Traps
- When the last room tab goes, the absence path reports to fair-play itself: do not count the stretch twice.

## Why this way
The same aggregation exists three times and one copy has the extra call. Knowledge: `docs/knowledge/presence-and-abandonment.md`.

## Done when
- `server/tests/multi-tab.test.js`: rated game, visible tab closed / detached with an away tab left → away stretch recorded once, ended when the tab is shown again.
