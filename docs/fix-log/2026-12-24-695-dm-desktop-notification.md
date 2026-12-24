# 2026-12-24 16:03 — #695 No desktop notification for private messages
## Prompt
"khôi phục cả hai phần như v1 đi" (#695: restore both the permission ask and the notification)
## Root cause
The v2 port of private-chat.js kept the chime, badge and toast but had no `Notification` call at all. The todo named only the missing
ask; `showNotification` was lost too, so restoring the ask alone would have prompted for nothing.
## Fix
- New `client-v2/src/dm-notify.ts`: ask only while the permission is "default"; show only when it is granted and the page is hidden or unfocused.
- `shell-store.ts`: `sendDm` asks; `onPrivateMessage` notifies in the server-chosen tab only (not `silent`); a click focuses the page and
  opens the thread. `home-user-card.tsx`: Message asks. Same moments as v1; the Message buttons on profile/social do not ask (nor did v1).
- Branch `fix/695-dm-desktop-notification`, off dev. No shared/public change, no `?v=` bump.
- Not restored: v1 also flashed the sender in the tab title.
## Verification
- home-user-card + shell-social vitest files: 4 of the new cases failed before the fix, all pass after; client-v2 build OK.
- Not verified: a real browser prompt and OS notification. Android Chrome has no page-level `Notification` constructor: nothing shows there.
