# B727 — delete-user: locked heir for a club, names kept in tournament data
**Status:** ✅ FIXED 2026-12-26 (owner: rename all three names; locked heir only when no active member is left).
**Area:** `server/db/delete-user.js`, `server/scripts/admin.js` (preview), `server/tests/admin-delete-user.test.js`
**From:** security review of #726, 2026-12-26   **Depends:** #726

## Problem
1. `ownedClubs` picks an heir without checking `users.locked_at`, so a locked account can become club owner.
2. `tournaments.organizer_name`, `tournament_teams.captain_name` and `tournament_players.display_name` keep the old name.
   `/privacy` only says the name may remain in games played.

## Scope
1. Skip locked members as heir; show the choice in the preview. Decide what happens when only locked members remain.
2. Owner decides which tournament names become "Đã xoá" (organizer, captain, player entry); then implement, or
   change the `/privacy` text in `server/seo/legal-content.js`.

## Don't
- Don't delete a club just because every other member is locked.
- Don't rename `games.*_player_name`: `/privacy` allows it.
- Open sockets surviving a CLI delete is not part of this item (CLI prints a restart note).

## Traps
- A running server holds tournaments in memory: a CLI rename shows only after a restart.

## Why this way
Found after #726 shipped; `delete-user` runs by hand, so fix before its first real use.

## Done when
- Test: a locked officer is not chosen; a club with only locked members survives.
- The tournament-name decision is recorded and covered by a test or a text change.
