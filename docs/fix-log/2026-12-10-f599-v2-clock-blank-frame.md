# 2026-12-10 20:56 — #599 v2: seat clocks were blank for a frame when first shown (room + tournament match)
## Prompt
"Tiếp tục #599 Playwright port trên feature/v2-e2e-port ... rồi sửa các lỗi v2 đã xác nhận." Found by the v1 specs run against v2 (`E2E_UI=v2`).
## Root cause
`Seat` bound the clock in `useEffect`, deferred past the commit; v1 fills the text in the same render. Showed up as the flaky `seatcard-clock-mobile` spec (`got ""`).
## Fix
`useLayoutEffect` for the bind in `pages/room.tsx` and `pages/tournament-match.tsx`; `clock.ts` unchanged.
## Verification
One jsdom test per page asserting the text with no flush (both failed before). Full chromium run, v2 64/64 and v1 64/64; client-v2 vitest 298/298; `npm test` 7067/7067. Firefox/WebKit not run. Spec change, not an app bug: `kick-blocked-interrupted` treated the disconnect's presence `room:updated` as a successful kick; it now requires `users.removed` to name the target.
