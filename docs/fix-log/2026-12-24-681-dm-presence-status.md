# 2026-12-24 13:07 — #681 DM thread shows the partner's presence
## Prompt
"do #681"
## Root cause
The v2 port left out v1's partner lookup (`lobby:online_query {ids}`, #381/#497). `DmThread.online` changed only on an incoming
message or an offline event, and only guests saw it rendered. Server side was already complete.
## Fix
`shell-store.checkDmPresence` asks when a thread is on screen, every 20 s and on return to the tab; a friend's `st` wins over
`online`, offline events clear it. The thread head shows dot + label through presence-view; unknown shows nothing.
v1's disabling of the composer for an offline partner was not ported (status only was reported).
## Verification
`client-v2/tests/shell-social.test.tsx` (#681: guard now plain + 2 tests). Gate: cache-bust, typecheck, jest, client build, vitest pass.
Chromium on an isolated server: stranger offline/online, friend with hidden tab "away", 1280px and 360px; both "playing, away" labels fit at 360px (injected text, layout only). Not run: real phone, a live game.
