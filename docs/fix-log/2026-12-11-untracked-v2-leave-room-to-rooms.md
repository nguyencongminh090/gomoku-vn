# 2026-12-11 16:08 — untracked v2: "Leave room" landed on home instead of the Rooms page
## Prompt
"\"Rời phòng\" user tự trả về home. Tôi muốn \"rời phòng\" trả về trang Phòng."
## Root cause
`room-store.ts` `lost()` is the single exit for every way out of a room and always navigated to `/`.
## Fix
`room:left` now goes to `/#rooms`. The match-end "Back to home" button passes `/`, as its label says. Kicked,
destroyed and refused joins still go home. Branch `fix/v2-leave-room-to-rooms` off `dev`. v1 `client/` untouched.
## Verification
New case in `client-v2/tests/room-store.test.tsx` (failed before the fix). client-v2 323 pass, 3 runs; one earlier
run failed a `home.test.tsx` Rooms case once, not reproduced. `tsc` clean. Chromium 1280x800 and 390x844, temp DB.
Not checked: real phone, Firefox, WebKit, match-end button in a browser.
