# F567 — Tournament grace: only the match page resumes the clock (room #422 parity)
**Status:** DONE ✅ (2026-12-07)
**Area:** server/socket/handlers/TournamentMatchHandler.js (`_resumeGrace`, `resyncOnConnect`), client/js/socket-client.js auth
**From:** found while building #566, 2026-12-06   **Depends:** #566

## Problem
#566 ends a player's grace on ANY new socket (`resyncOnConnect` runs on every connection). A player who comes
back on the tournament list / home page restarts their clock while not looking at the board. The room only
resumes from the room page (#422, `auth.roomPage`).
## Scope
1. Resume only from a socket that is on tournament-match.html for that pairing (handshake flag, or on `tmatch:subscribe`).
2. Other pages keep the grace running (no restart of the window, as #422).
## Don't
- No change to the budget core or the budget-out result.
## Traps
- `resyncOnConnect` also joins every player socket to the match room; keep that (presence, tmatch:init on reload).
## Done when
- Server test: a non-match-page socket leaves the clock stopped; the match page resumes it. Real-browser check.
## Resolution
- `client/js/socket-client.js`: `isTournamentMatchPage()` + `auth.tmatchPairingId` from `?pairingId=` on `tournament-match.html`.
- `server/socket/handlers/TournamentMatchHandler.js`: `_resumeGrace(io, socket, userId, pairingId)` resumes only that pairing; `resyncOnConnect` resumes only when `auth.tmatchPairingId` is set (still joining the room); `tmatch:subscribe` also resumes idempotently for cached clients.
- Verified: Jest (`npm test` 342/342, 6160 tests) + real Chromium check (home page keeps clock stopped, returning to match page resumes it).
