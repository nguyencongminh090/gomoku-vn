# 2026-12-13 14:56 — #641 Keep Me active on the viewer's profile
## Prompt
Apply Solar Flow Tabs to the site's mobile navigation.
## Root cause
The profile page replaces /profile with /u/:username. The shell treated all named profiles as someone else's,
clearing the active link just after the redirect.
## Fix
Compare the named profile with the username already fetched for the signed-in user's account chip.
## Verification
Shell tests cover own, other and signed-out profiles. Chromium follows all five links, Back and resize.
