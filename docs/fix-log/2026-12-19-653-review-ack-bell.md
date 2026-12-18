# 2026-12-19 01:40 — #653 review follow-ups: ack guard + bell merge
## Prompt
"fix the room-store ack guard / fix all" (findings of /code-review on 57ea7e27)
## Root cause
- room-store/tmatch-store: #653 guard `gs !== state || gs.moveCount !== count` returned before the `res.error` branch, so a refusal arriving after any other update (undo, snapshot) left the optimistic stone on the board with no message.
- shell-store: `onNotify` bumped `bellVersion`, so an in-flight bell/shell fetch was discarded and only the pushed item remained until the next poll.
## Fix
- Superseded ack: a refusal still clears its own stone (same x,y only, never a newer one) and shows the message; retries/timers stay skipped.
- Pushes during a fetch are kept in `pushedDuringFetch` and merged into the response (deduped by id, unread += missing).
- Not changed (verified, by design / no defect): `session:me` refresh superseding `/api/shell` is the intended handshake-gap reconcile (test "member startup shares one request"); moves-decode.js bundles fine under Vite (build checked); static moved after /api routers is covered by standalone-pages.test.js.
## Verification
room-store.test.tsx (new refusal test fails without the fix), shell-social.test.tsx (2 new merge tests), npm test 4930 jest + 544 vitest green.
