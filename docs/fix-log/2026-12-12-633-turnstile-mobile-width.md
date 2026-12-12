# 2026-12-12 16:50 — #633 Turnstile challenge squeezed to half width on phones
## Prompt
sửa ngay lỗi điện thoại rồi deploy
## Root cause
`SocketClient._challenge` placed the widget host at `position:fixed; left:50%` with no width. Shrink-to-fit gives a fixed
box only the space right of its left edge, i.e. half the viewport, so phones (< 600 px) squeezed the 300 px widget to
180-195 px and hid its checkbox. Desktop (≥ 600 px) was unaffected, which is why #631's checks missed it.
## Fix
Full-viewport fixed flex overlay (`top/right/bottom/left:0`, centred, `pointer-events:none`) holding a widget host with
`pointer-events:auto`; the overlay is removed in `finally`. Kept test: socket-client-direct-route.test.js (overlay spans the
viewport, no transform, pass-through, removed after the callback).
## Verification
Test failed before the fix, passes after; npm test 6974/6974; cache-bust OK.
Isolated server (temp DB, forced-interactive test sitekey, Siteverify mocked server-side), Playwright: host box 300 px at
360/390/600/768 px wide (before: 180/195/300/300). Real Chrome (DPR 1): widget centred, checkbox passed, socket connected.
Not verified: a real phone. Playwright at DPR > 1 draws the Turnstile iframe at 300/DPR px on any width (emulation artefact).
