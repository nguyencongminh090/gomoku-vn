# 2026-12-21 02:30 — untracked: room-gone notice uses the connection pill
## Prompt
"Phòng chơi không tồn tại…" still used the old design; make it look like "Kết nối lại…".
## Root cause
1ac2d99e restyled only `#status-banner`. The room-gone/closed/kicked/refused notice is a separate element
(`.v2-notice`, `app.tsx`) with its own full-width strip CSS in `app.css`, so it kept the old look.
## Fix
The notice takes the `.status-banner` class (one look, one source) with a still dot, since nothing is in progress.
It stacks past the connection pill when both show. `.status-banner` gets `width: max-content`: a fixed box at
`left: 50%` shrank to half the viewport and wrapped at 320 px. `.v2-return` (has a button) is unchanged.
## Verification
`shell-social.test.tsx`: failed before, passes after. Chromium on an isolated server, real `/room?id=ZZZZZZ`
at 1280, 390 and 320 px: pill shown, no overlap with the connection pill (short and longest text), hides by itself.
