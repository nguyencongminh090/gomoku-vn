# B555 — A tournament check-in never expires; a stale one starts a game with an absent player
**Status:** OPEN (decision needed)
**Area:** server/managers/tournament/PairingLifecycle.js (markReady), TournamentManager.js
**From:** #550 review 2026-12-05   **Depends:** —

## Problem
`markReady` adds to `readyPlayers` with no expiry. A checks in and leaves; days later B checks in ->
InProgress at once, A absent, A loses on time. Pre-existing, but F550 (deadline = end date) widens
the exposure from hours to weeks.
## Scope
1. Expire a check-in (presence on the pairing/room, or a TTL), and/or require both check-ins within
   one short window. Pick one and document it.
## Don't
- Change the walkover rule at the deadline (one ready -> Walkover) beyond what expiry needs.
## Traps
- Deadline walkover counts `readyPlayers.size === 1`: an expired check-in must not lose that claim
  silently (or decide it explicitly).
- Series: next game's check-in also goes through markReady.
- readyPlayers is NOT persisted (reload resets it to empty, TournamentManager.js:239): keep in-memory.
## Why this way
Not built: needs the expiry rule.
## Done when
- jest: stale check-in does not start a game; fresh pair of check-ins does.
