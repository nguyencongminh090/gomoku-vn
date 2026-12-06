# B555 — A tournament check-in never expires; a stale one starts a game with an absent player
**Status:** ✅ FIXED 2026-12-06 — TTL 10 min + walkover claim around the appointment (fix-log 2026-12-06-555)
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
User 2026-12-06: TTL 10 min (not socket presence: drops on reload/flaky network). Lapsed check-in
keeps the walkover claim if made in [anchor - TTL, anchor + 30 min]; anchor = agreedTime, or for a
mid-series game the moment it re-entered Ready (agreedTime stale; one-line switch to null in
_checkInClaimWindow if mid-series should lose the claim).
## Done when
- jest: stale check-in does not start a game; fresh pair of check-ins does.
