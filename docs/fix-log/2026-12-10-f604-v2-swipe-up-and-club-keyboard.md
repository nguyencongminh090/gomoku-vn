# 2026-12-10 16:24 — #604 v2 phone stage swipe-up, club keyboard fold
## Prompt
"do #604, mục Next session"
## Root cause
No `touch-action` on `.rail > .stage` (v1 too), so the browser took the pan: `pointercancel`, sheet never opened.
v1 `club.js` `syncKeyboard` / `fitHints` were never ported to the v2 club page.
## Fix
e834cf41: one rule in `client-v2/src/app.css`; port in `pages/club.tsx` + `club-chat.tsx`. `client/` untouched.
## Verification
Vitest +2, `v2-room-check` CDP swipe (failed before the rule). `npm test` 7057. Not tried on a real phone.
