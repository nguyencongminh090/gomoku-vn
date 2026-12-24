# 2026-12-24 22:19 — #716 A challenge toast covers the open notification panel
## Prompt
Item #716: the toast stack sits over the open bell panel.
## Root cause
`ToastStack` drew every toast regardless of the panel (`--z-toast` 1200 over `.pbell__panel` 30).
Two things made hiding unsafe on its own: panel answers passed no `toastId` (the toast stayed live), and
`notifOpen` stayed true when the nav unmounted (room, match, login).
## Fix
- A toast whose `notifId` is in `panelNotifs` (first 8, shared with the panel) is not drawn while the bell is open.
- `challenge_accepted` and `room_invite_declined` info toasts carry `notifId` too. DM and locally made toasts have none
  and stay on top.
- `answerChallenge`, `answerRoomInvite` and the Social page's challenge list dismiss by challengeId / inviteId on ok and 404.
- `ShellNavActions` closes the panel on unmount.
## Verification
`tests/shell-social.test.tsx` #716: 18 of 20 new cases failed before (the 2 "failed answer keeps the toast" are guards).
The #713 terms tests now read the toast before opening the bell. Build OK. No browser pass.
The login-bounce case preloads the lazy login page: without it the test failed in the full gate (chunk slower than the 20 ms flush).
