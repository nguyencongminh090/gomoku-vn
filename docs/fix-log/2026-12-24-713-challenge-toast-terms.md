# 2026-12-24 16:39 — #713 Challenge toast shows no clock or rule toggles
## Prompt
"Work through the open TODO items" (#713); owner: clock and toggles in both the toast and the bell row, stake kept.
## Root cause
A dialog challenge has `time: null`; its clock and toggles are only in `settings`. `shell-store.ts` `challengeSummary` never read
`settings`, and the bell row printed the stake alone. Only `pages/social.tsx` `describeChallenge` worded the full terms.
## Fix
New `client-v2/src/challenge-terms.ts`: `describeChallenge` / `challengeClock` moved unchanged from social.tsx, plus `challengeTerms`
(toast `sub` and bell row). A payload without `settings` keeps the old wording (`m30` = per move). With settings both surfaces now
also show board size and series length, stake first, as /social does. No CSS or `?v=` change. Branch `fix/713-challenge-toast-terms`.
## Verification
`tests/shell-social.test.tsx`: 13 `#713` cases replace the two `#698` ones (stake order changed, stake none covered by the rest).
They failed 13/13 before the fix and pass after; with `social-profile-settings.test.tsx` (unedited) 157/157. Build OK; the social
page code stays in its own chunk. Knowledge: `i18n-and-server-message-codes` (all keys are in shipped prefixes).
Not verified: real browser, phone width, full gate, e2e.
