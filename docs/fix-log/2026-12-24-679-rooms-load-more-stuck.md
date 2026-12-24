# 2026-12-24 15:28 — #679 Rooms "Xem thêm" stays disabled after a tab switch
## Prompt
"Work through the open TODO items" (#679)
## Root cause
`queryRooms` sets `moreBusy = true`; `selectTab` bumps `querySeq`, so the reply returns early as stale and
nothing clears the flag. The screen is cached per socket client, so the button stays disabled.
## Fix
- `client-v2/src/shared/js/rooms-h.js` `selectTab`: clear `moreBusy` when the rule changes. The stale-reply
  early return is left alone, so an old reply cannot unlock a newer request.
- Only `selectTab` and `queryRooms` bump `querySeq`; snapshot, patch and reconnect do not.
- Branch fix/679-rooms-load-more-stuck (off dev). `cache-bust.js --write` rewrote no refs.
## Verification
- `client-v2/tests/rooms-h.test.ts`: `it.fails` guard is now `it`; new test covers a switch while loading,
  the new tab's request, and a late old reply. Both failed before the fix, pass after.
- client-v2 build and cache-bust verify pass. Not run: e2e, real browser.
