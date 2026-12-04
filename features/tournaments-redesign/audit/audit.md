# Tournaments: audit of the current screens (2026-12-03)

Method: no-DB screenshots (`audit/shoot-current.js`): a static server over `client/`, socket.io replaced by a
fake that answers `tournament:subscribe` / `tournament:get` from `audit/fixtures.js`, `/api/**` answered with stub
JSON. Viewports 375×812 and 1440×900, dark and light. Shots in `audit/shots/`, numbers in `audit/shots/measure.json`.
Fixture: 6 tournaments on the list; detail = active Swiss (8 players, round 3/5, my match `Ready`) and a draft Swiss.

## Top UX problems (evidence first)

| # | Problem | Evidence | Job hit |
|---|---|---|---|
| U1 | The list's register action is a 16px-tall text link, styled the same as "Huỷ đăng ký" and "Huỷ giải đấu" | `list-dark-375`: "Đăng ký" button height 16px (19px at 1440); WCAG 2.5.8 floor is 24px, project floor 44px at ≤860px. The only filled button is "Tạo giải đấu" (organizer action) | register in few steps |
| U2 | Detail page of an open tournament has no Đăng ký at all | `detail-draft-*`: no primary button; main content is the empty "Chưa có cặp đấu nào" box. Registration exists only on the list card | register |
| U3 | Detail shows nothing worth joining for: no start date, time control, rule, capacity, deadline | `detail-draft-*`: header = format, status, player count, organizer, "Vòng 1 / 5" (shown before the start). `ruleSet` is in `tournament:detail` but never rendered | find one worth joining |
| U4 | The "your turn" banner costs an extra tap: its button only scrolls | `detail-active-375`: banner "Xem cặp đấu" at y=342 scrolls; the real "Sẵn sàng" sits at y=612 inside the pairing card | my next match |
| U5 | Status is a chip among 5 to 6 equal chips per card, repeated inside its own filter tab | `list-*`: every card in "Sắp diễn ra" carries a "Sắp diễn ra" chip; the format, count, organizer and club chips have equal weight | status at a glance |
| U6 | No date on the list | `listTournaments()` has no `startsAt`; the card cannot say when a tournament starts | find one worth joining |
| U7 | Pairings tab on a phone is a 2185px wall: every past round open, each result stated twice (pill "Hoàn thành" + "Kết quả: …") | `detail-active-dark-375-full`: doc height 2185px for 8 players and 3 rounds | follow / where I stand |
| U8 | Card inside card inside card: folder tabs, then `.ui-shell` box, then a box per pairing | `detail-active-*` | light and airy |
| U9 | Middle-dot joined facts still in the UI | pairing meta `"Đề nghị: … · còn 5 giờ"` (`tournament-detail.js:618`), bracket card "Bàn 2 · Đang đấu" | user rule |
| U10 | Title of the detail page is body-sized | `detail-active-light-1440`: name at about 16px, the same as the meta line | hierarchy |
| U11 | Filter row on a phone: "Tất cả" is cut off and the format select takes its own row | `list-dark-375` | navigation |

Not a product bug: the bell badge read "undefined" in the first run because the stub `/api` returned `{}`; the stub now
returns the real shape and the badge is gone.

## What the redesign must keep
- Organizer tools (start, cancel, drop, resolve dispute, approve reschedule) stay reachable; they are secondary on every
  screen and go behind one "Quản lý" control.
- Auto-enter on `InProgress` (`checkAutoEnterMatch`), Swiss/RR/DE/team renderers' data, hover-to-track a player.
