# 2026-12-26 13:11 — #727 delete-user: locked club heir, names kept in tournament data

## Prompt
"Do #727"; owner answer on the names: "Đổi cả ba". Branch `fix/727-delete-user-follow-ups` off `dev` (#726 is not on `main`).

## Symptom
Security review of #726, before first real use: a locked account could become club owner; organizer, captain and player-entry names survived deletion.

## Root cause
`ownedClubs` never read `users.locked_at`; #726 listed the tournament id columns as KEPT but not the name copies stored beside them.

## Fix
- Heir order: unlocked first, then officer, then oldest member. With only locked members left the club is kept and goes to one of them; the CLI preview says LOCKED (a `WHERE` filter would have deleted the club).
- Owner chose to rename all three (`TOURNAMENT_NAMES`) to "Đã xoá"; matches the current `/privacy` text, so it is unchanged. `games.*_player_name` stays.
- A running server shows the old tournament names until restart; the CLI note says so.

## Verification
`server/tests/admin-delete-user.test.js` (heir cases failed before the fix). `npm test` 5051/5051, typecheck and cache-bust OK; client-v2 not run (server only).
