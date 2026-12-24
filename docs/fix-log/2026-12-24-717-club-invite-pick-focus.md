# 2026-12-24 22:17 — #717 Club invite: picking a suggestion lost the focus
## Prompt
Implement #717: after a pick, focus `#cb-invite-name`, as v1 did.
## Root cause
The pick empties the suggestion list, so the focused button unmounts and the focus falls to `<body>`. The v2 handler never
moved it back to the field.
## Fix
`client-v2/src/pages/club.tsx` `Requests`: a ref on `#cb-invite-name`, focused in the pick handler. Focus fires no `input`
event, so it starts no search (#709). Branch `fix/717-club-invite-focus` off dev; no `?v=` bump.
## Verification
New test `#717` in `client-v2/tests/club-guards.test.tsx`: pick from the focused button, focus in the field, no list, one
request, again 1000 ms later. Failed before on the focus assertion (1 failed, 110 passed); after: 111 passed, also alone
with `-t`. client-v2 build passes. No browser check: pick by Enter (must not also submit the form), Space and touch at 375 px.
