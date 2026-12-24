# B679 — Rooms "Xem thêm" stays disabled after a tab switch
**Status:** ✅ FIXED 2026-12-24 (selectTab clears moreBusy; 2 tests in client-v2/tests/rooms-h.test.ts)
**Area:** client-v2/src/shared/js/rooms-h.js
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
`queryRooms` sets `moreBusy = true`; a reply that arrives after a tab change returns early and never clears it.
The "Xem thêm" button is then disabled on every tab, and the screen is cached per socket client.

## Scope
1. Clear `moreBusy` when the rule changes (`selectTab`).
2. Turn the `it.fails` in client-v2/tests/rooms-h.test.ts into `it`; cache-bust after the edit.

## Done when
- The button works after switching tabs while a page is loading.
