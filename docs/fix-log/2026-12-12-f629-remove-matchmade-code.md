# F629 — dead matchmade-session code removed
**Date:** 2026-12-12  **Branch:** dev (uncommitted)

## Done
- Server: `room.matchmade/matchGames/matchMax` branches, `openMatchDecision`/`closeMatchRoom`, `match_abandoned`
  listener + emits, MATCH_SEAT_LOCKED/LIMIT_REACHED, serialized fields, `cooldownLeftMs`, `QUICK_RULES`.
- v1 client: match-end modal, auto-ready, `leaveMatch`, stand-up/sit lock, empty score dots, `match_end.*` + 5 `err.match_*` strings.
- v2: same (room.tsx modal, `autoReady`, types, ScoreHero future dots, vite `match_end.` prefix).
- Tests removed: match-session, room-matchmade-no-start-modal, quick-match cases (RoomManager, graceful-drain, room-stage, room-return-tab, v2 room-store, abandonment cooldown).

## Decision (scope item 3)
`match_abandoned` only closed the room; repeat-leaver records come from DisconnectHandler, so nothing else feeds them. No change needed.

## Kept
`PairRoom` + `err.match_room_failed` (ChallengeService uses them). Disconnect grace budgets untouched.

## Verify
`rg -i matchmade` clean outside docs; `npm test` green except the removed room-stage case (fixed); client-v2 vitest 333 pass, tsc clean.
