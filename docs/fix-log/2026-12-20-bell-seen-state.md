# 2026-12-20 23:51 — Bell badge stayed after the user viewed the notifications
## Prompt
"Icon notify vẫn hiện thông báo khi user đã nhấp xem. Kiểm tra các trạng thái, xem, đã xem, chưa xem."
## Root cause
- Bell: opening the panel (or Social #notifs) only refetched the list. Nothing told the server it was seen, so the badge only dropped per clicked row or via "mark all read".
- DM icon: for a thread whose history was already loaded, openDm returned before markDmRead, and reopening the drawer on the same thread only zeroed the local count. The server kept the rows unread, so the badge came back on the next poll. Same for a DM that arrived in the open thread of a hidden tab.
## Fix (client-v2/src/shell-store.ts)
- States: unread (badge + highlight) → seen (list on screen in a visible tab: POST /api/notifications/read, badge gone, row stays highlighted until the list closes) → read. One rule, markSeenIfViewing, runs after every bell fetch and push.
- Mark-all also covers rows past the 8 shown in the panel: the badge means "new since you last looked". Pending invites/challenges keep their buttons.
- readActiveDm on drawer open / tab visible; openDm on a loaded thread always posts the read.
- Not changed: a second window still updates its badge on focus or the next poll.
## Verification
shell-social.test.tsx: 7 new tests against a stateful fake server (6 failed before the fix). No real-browser pass.
