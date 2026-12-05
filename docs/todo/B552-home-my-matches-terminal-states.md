# B552 — Home "my matches" lists finished pairings and lacks an InProgress label
**Status:** ✅ FIXED 2026-12-05 — fix-log 2026-12-05-552-home-my-matches-terminal-states
**Area:** server/routes/home.js (myMatchesOf), client/js/lobby-home.js, client/js/i18n.js
**From:** found during #550 2026-12-05   **Depends:** —

## Problem
`myMatchesOf` skips only `Completed`, so Walkover / DoubleNoShow / OrganizerAdjusted / Cancelled pairings
stay on Home and render the raw key `home.match_Walkover` (no i18n key). A live pairing is `InProgress`,
but i18n has only `home.match_Playing` -> raw key too. Open round robin (#550) makes it common: one
withdrawal leaves up to N-2 Walkover rows on each opponent's Home.
## Scope
1. Skip every PairingLifecycle.TERMINAL_STATES pairing in myMatchesOf.
2. Label InProgress (map to home.match_Playing or add home.match_InProgress, vi+en).
## Don't
- Change the #550 ordering (live, agreed by time, pending, unscheduled).
## Traps
- home-route.test.js 'skips Completed' case: extend to every terminal state.
## Why this way
Root cause is the server filter, not the client label.
## Done when
- jest home-route: terminal states skipped; jsdom lobby-home: InProgress row shows a translated label.
