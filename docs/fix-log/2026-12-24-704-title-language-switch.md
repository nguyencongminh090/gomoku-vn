# 2026-12-24 15:34 — #704 tab title keeps the old language after a language switch
## Prompt
"Work through the open TODO items" (#704)
## Root cause
`TitleSync` (client-v2/src/app.tsx) ran its effect on route change only, and its `opened` guard kept the server
title of the opened page for good.
## Fix
`TitleSync` also depends on `lang`. On a switch it ignores the `opened` guard and sets the route's title key, or
`Play3CR` when it has none (e.g. /settings, whose server title was in the old language). Routes in `OWN_TITLE`
(room, tournament, club, profile, replay, puzzle) keep their title. Without a switch: unchanged (#614).
Only club, profile and puzzle set `document.title` themselves, on data load; no switch control is on those pages
(switches: login, /settings, the match room's gear), so they were not made to react to `lang`.
Branch fix/704-title-language-switch. No `?v=` bump.
## Verification
client-v2/tests/shell.test.tsx: guard is now a plain test, plus 4 opened-page retitle cases (the guard and 3 of them failed before the fix; the match one failed
while the match page was in `OWN_TITLE`) and 6 "title left alone" cases (failed with `OWN_TITLE` emptied). 45/45 pass;
client-v2 build OK.
Not verified: real browser. Opened room, tournament and replay pages keep the server title in the old language.
