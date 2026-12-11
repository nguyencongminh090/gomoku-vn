# 2026-12-11 08:25 — B609 v2: the phone's Back button leaves the room by accident
## Prompt
"Players can leave the room by mistake by pressing the system Back button on mobile. Block it; leave only through
the in-app controls."
## Root cause
The v2 router treats Back like any navigation: `popstate` changes the route, the room store detaches from the
board (seat kept, absence grace and clock running). Nothing on the room page registered a guard. A room opened
from an invite link also has no app entry under it, so Back leaves the site without any `popstate`.
## Fix
`lockBack()` in `router.ts`: while the room is joined, every history traversal is undone and a toast names the
Leave button. `navigate()` is not affected (Leave, menu links, server-driven exits). Link-opened room: Home is
put under it after the first tap (Chrome's Back skips entries added without one). Applies to players and
spectators. Not covered: closing the tab/app, typing a URL, Back before the first tap on a link-opened room.
## Verification
`client-v2/tests/back-lock.test.ts`; the new `room-store.test.tsx` case failed without the fix. client-v2 304
pass, `tsc` clean. Headless Chromium, Pixel 7 emulation, throwaway DB: 3x Back stays (from lobby and from a
link), Leave button exits. Not checked: real Android/iOS device, WebKit, Firefox, the history-intervention
skip rule (headless `history.back()` does not exercise it).
