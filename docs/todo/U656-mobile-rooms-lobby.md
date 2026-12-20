# U656 — Mobile Rooms lobby, option B
**Status:** ✅ DONE 2026-12-20 on dev
**Area:** client-v2/src/shared/js/{rooms-h,i18n}.js, client-v2/src/shared/css/rooms-h.css, client-v2/src/pages/home-rooms.ts (markup)
**From:** User selected [mockup B](../../rooms-mobile-mockup.html) on 2026-12-20. **Depends:** —

## Problem
The phone lobby hides everyone behind “Xem người online”. With five online and only one live game,
the room feels empty. Controls take four rows and “Vào” gives spectators little guidance.
“Việc để mọi người nhìn thấy nhau trên UI có thể tăng cảm giác thân thiện”

## Scope
1. Follow B (right preview, “Danh sách gọn”). Use warm paper tones, muted green and fine dividers.
   Put “Mở bàn” beside the heading and online/playing counts.
2. Show a compact overlapping row of up to five real online avatars with “Xem tất cả” opening
   the existing searchable roster. Keep the same avatar rendering and fallback as elsewhere.
3. Keep rule counts, extra rules, guide and sorting accessible above the compact list.
4. Align names and Elo with a right-side action. Keep room code, state, viewers, clock, mode and club limits.
   Use “Vào bàn” for open tables, “Xem bàn” for full tables and “Xem ván” for live games. Localize labels.

## Don't
- Leave desktop, global navigation, game screen, backend and entry permissions unchanged.
- Never ship sample people, counts or artwork from the mockup.

## Traps
- Mobile defers roster updates while the sheet is closed. Refresh avatars via the existing query and debounce. Sheet searches and pagination must not replace the preview.
- Why B: people stay visible and more tables fit. See docs/knowledge/ui-ux/ux-responsive-mobile-first.md.

## Done when
- jsdom covers roster updates with the sheet closed, search isolation and all three action labels.
- Compare B in a mobile browser at 320–463 px with zero, one and several tables. Check long names,
  tap targets, roster access, rule switching, sorting, entry and scrolling past the bottom bar.
- Verify desktop remains unchanged and cache-bust checks pass.

## Implementation (merged into dev at `e7a494f2`) · [Timeout reproduction](../notes/2026-12-20-656-roster-timeout.md) · [Roster recovery](../fix-log/2026-12-20-656-roster-timeout.md)
- Phone card markup comes from a JS branch at the same 861 px breakpoint, so desktop markup is unchanged.
- The faces use their own unfiltered query; an unfiltered first-page roster load also fills them.
- Differs from B: state colours keep the app's meaning (green = playing, amber = waiting); CSS dividers
  replace "·"; warm paper is light mode + default skin only, dark and other skins keep their tokens.
- Verified: real Chromium 320/390/463 px with 0/1/3 tables; desktop 1280 px screenshots before vs after.
- Review fixes 2026-12-20 (header overlap, stale roster, duplicate queries): [fix-log](../fix-log/2026-12-20-656-review-header-roster-queries.md).
