# B713 — Challenge toast shows no clock or rule toggles
**Status:** ✅ FIXED 2026-12-24 — toast and bell row show every term; Chromium 1280 and 375 px checked after the merge
**Area:** client-v2/src/shell-store.ts (`challengeSummary`)
**From:** agent note on #698, 2026-12-24   **Depends:** —

## Problem
A challenge sent from the dialog has `time: null`; its clock and toggles are only in `settings`, which `challengeSummary` does
not read. The toast has an Accept button, so a player can accept without seeing them. #698 added the stake only.

## Scope
1. Show the clock and the toggles in the toast (and decide the same for the bell row, which has Accept too).
2. Share `describeChallenge` / `challengeClock` from pages/social.tsx instead of a second copy.

## Don't
- No " · " between facts.

## Traps
- shell-store.ts loads on every page: moving the helper must not pull pages/social.tsx into the main bundle.

## Done when
- Toast tests for blitz, per move, per game and each toggle.
