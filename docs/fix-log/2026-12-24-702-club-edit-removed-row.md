# 2026-12-24 15:32 — #702 club chat edit mode survives a removed row
## Prompt
"Work through the open TODO items" (#702)
## Root cause
The 8 s interval keeps the first render's `fetchChat`, where the `editing` state is always `null`, so `endEdit`
never ran for a row removed by a tick.
## Fix
- `client-v2/src/club-chat.tsx`: `editing` is mirrored in the `cur` ref (like `msgs`); `fetchChat` reads it after the reply arrives.
- Other values the interval closure reads are not stale: the rest goes through refs or setters, `base`/`slug` follow
  the `[slug]` effect, `onNewest` only calls a functional setter.
- Noticed, not fixed: `visible=` sends `list.slice(0, 200)` (the oldest rows), so with more than 200 rows loaded a
  removal of a newer row may not be reported. Branch `fix/702-club-edit-removed-row`; no `?v=` change.
## Verification
- `club-guards.test.tsx`: the edited-row guard (now `test`, also checks composer and send label) failed before, passes after.
- New "another row removed keeps the edit" test passes before and after by design; it fails if the id check is dropped.
- Full file and `client-v2` build pass. No real-browser pass.
