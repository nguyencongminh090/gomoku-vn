# 2026-12-24 15:35 — #701 club poll: a late tick repaints over my vote
## Prompt
"Work through the open TODO items" (#701)
## Root cause
`fetchChat` (client-v2/src/club-chat.tsx) dropped stale `edited` rows by per-row version but applied `d.polls`
unconditionally, and a vote/close answer never bumped the version.
## Fix
- Polls travel on the same `GET /messages` tick as edits, so they reuse `cur.current.ver`; no second mechanism.
- `PollCard` `onChange` (vote and close) bumps the row version when the write is answered, not when sent as edits
  do: a tick that leaves while the vote is in flight would otherwise carry the new version and repaint the old state.
  A refused write never bumps.
- The tick snapshots the whole version map: `polls=` can name a card past the 200 rows in `visible=`.
- Not changed: `saveEdit` timing, server. No `?v=` bump. Branch fix/701-club-poll-stale-tick.
## Verification
- tests/club-guards.test.tsx: `test.fails` #701 is now `test`, plus vote in flight and close (all 3 failed before).
  Refused vote and >200 rows guard against over-blocking and passed before too.
- Full file + `npm --prefix client-v2 run build`. NOT verified: real browser, e2e.
