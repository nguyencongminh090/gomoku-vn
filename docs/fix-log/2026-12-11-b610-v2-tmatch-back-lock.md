# 2026-12-11 15:59 — B610 v2: the phone's Back button leaves a tournament match room
## Prompt
"do #610"
## Root cause
`pages/tournament-match.tsx` never registered the #609 Back lock, so `popstate` routed away from the match (detach,
away notice and pause for the opponent). Reproduced by the new test before the fix.
## Fix
Same `lockBack()` while the match is loaded (players and spectators). Two hints: `v2.back_locked_match` while
`isLeaveLocked()`, else `v2.back_locked_tmatch` (the arrow button). `router.ts` and the room page untouched.
Branch `fix/v2-tmatch-back-lock` off `dev` (client-v2 is not on `main`). No `client/` edit, no `?v=` bump.
## Verification
New case in `client-v2/tests/tournament-match.test.tsx`; client-v2 322 pass, `tsc` clean. Chromium 390x844 after
a desktop-size start, temp DB: Back stays when seated, after a reload plus one tap, and once decided; the result
card link leaves. Not checked: real phone, Firefox, WebKit, spectator view in a browser.
Noticed, not changed: the Play3CR logo still leaves a match mid-game (pauses it; return banner on home).
