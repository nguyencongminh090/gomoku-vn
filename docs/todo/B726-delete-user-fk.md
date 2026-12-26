# B726 — `admin.js delete-user` fails for any account with a rating

**Area:** `server/scripts/admin.js` `handleDeleteUser`, tables with `REFERENCES users(id)` (`server/db/schema.sql`)
**From:** #725: `/privacy` promises deletion within 30 days.

## Problem
The handler only clears `games` and `player_games`. Reproduced 2026-12-26 on a temp DB: a user with one `ratings` row →
`FOREIGN KEY constraint failed`. The other referencing tables without cascade will block the same way (not each tested).

## Scope
1. Decide per referencing table: delete, or keep and detach (game history, clubs the user owns, tournaments).
2. Implement in one transaction; regression test with a user that has rows in every referencing table.

## Done when
- The test passes and a rated user can be deleted on a temp DB.

**Status:** ✅ FIXED 2026-12-26 on `fix/726-delete-user-fk` (tombstone, not row delete: see fix-log).
