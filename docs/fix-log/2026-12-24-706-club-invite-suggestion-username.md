# 2026-12-24 15:45 — #706 Club invite suggestions show no @username
## Prompt
"Work through the open TODO items" (#706)
## Root cause
The v2 port of the club page rendered only `displayName` in the invite suggestion row; v1 showed `Name (@username)` (`client/js/club.js`).
## Fix
`client-v2/src/pages/club.tsx` `Requests`: the suggestion title is now `{displayName} (@{username})`. Plain JSX, so names stay text. Pick and invite logic untouched. Branch `fix/706-club-invite-suggestion-username`; no `?v=` bump.
## Verification
The `test.fails` guard became a `test`: exact text per row, two identical display names, an HTML name shown as text, picking the second row invites its username. Failed before the fix (rows had no @username), passes after.
`npx vitest run tests/club-guards.test.tsx` 105/105; client-v2 build OK. Not verified: real browser, full gate.
