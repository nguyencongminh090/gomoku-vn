# 2026-12-20 23:18 — Remove the table sort control from the Rooms screen
## Prompt
Hot-fix: remove the "Bàn chờ trước / Elo cao trước / Thời gian ngắn trước" control and its function.
## Root cause
Not a defect: the owner removed the feature (#439 S5 client side).
## Fix
On fix/remove-rooms-sort: home-rooms.ts drops the select; rooms-h.js drops the sort state and the sorted query mode;
rooms-h.css and i18n.js drop its styles and strings. Tables keep the server default order (open first, then most watched).
`lobby:rooms_query` still accepts `sort` for tabs opened before the deploy; no current client sends it.
## Verification
home.test.tsx: no select on the screen, and "load more" sends only rule and offset. Jest 4930 and Vitest 562 passed.
Chromium on an isolated server at 1280 and 390 px: no control, tab switching works, no page errors.
