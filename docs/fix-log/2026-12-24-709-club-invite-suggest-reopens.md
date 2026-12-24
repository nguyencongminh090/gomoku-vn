# 2026-12-24 16:42 — #709 Club invite suggestion list reopens after a pick
## Prompt
"Work through the open TODO items" (#709)
## Root cause
The v2 port of `Requests` ran the search from an effect on the field value, so a pick (`setName(username)`) searched again about 250 ms later. v1 searched on the `input` event only (`client/js/club.js`).
## Fix
`client-v2/src/pages/club.tsx` `Requests`: the search effect now runs on `query`, set only by typing. A pick and a successful invite empty it, which cancels the waiting timer and bumps `seq` so a request in flight is dropped; `seq` is now checked after the body is read (as v1 did), not before. Markup unchanged. Branch `fix/709-club-invite-suggest-reopens`; no `?v=` bump.
## Verification
Five tests in `client-v2/tests/club-guards.test.tsx`: pick (then typing again, under 2 characters), pick during the debounce, late response after a pick, body still being read at the pick, invite during the debounce. Four failed before the fix; the invite one guards the changed invite path and passed both ways.
`npx vitest run tests/club-guards.test.tsx` 110/110, each new test also alone; client-v2 build OK. Not verified: real browser, full gate.
