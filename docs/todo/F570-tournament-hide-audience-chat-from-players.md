# F570 — Tournament room: hide audience chat from players in match
**Status:** ✅ DONE 2026-12-07 — `feature/tournament-hide-audience-chat` (344/344 Jest suites, 6173 tests; real-browser 2 players + 2 spectators DOM + WS verified)
**Area:** `server/socket/handlers/TournamentMatchHandler.js`, `server/managers/ChatHandler.js`, `server/tests/TournamentMatchHandler.test.js`, `server/tests/ChatHandler.test.js`
**From:** user request ("Topic: Tournament Room, feature. 2. Hide chat from audience -> Players in match."), 2026-12-07   **Depends:** —

## Problem
`tmatch:chat_message` currently broadcasts every message via `chatManager.handleMessage(io, socket, matchRoom(pairingId), text)` to the whole match room. Spectators' messages reach the two seated players during a live match, allowing backseating/hints or distraction.

## Scope
1. Add a spectator-only socket.io room per match (e.g. `tmatch:<pairingId>:spectators`) joined on `tmatch:subscribe` only when `!match.entryByUserId.has(user.userId)`.
2. In `tmatch:chat_message`, route spectator-originated messages to the spectator room only, while player-originated messages continue broadcasting to `matchRoom(pairingId)` (both players + spectators). System `chat:message` events continue reaching everyone.
3. Keep `chatManager.handleMessage` as the single path for sanitization, profanity filtering, and rate limiting.
4. Add server tests in `server/tests/TournamentMatchHandler.test.js` for: spectator→spectator visible, spectator→player hidden (including multi-tab player), player→player and player→spectator visible, system messages visible to all, rate-limit/profanity intact.

## Don't
- Do not rely on client-side filtering (players could still read spectator chat in DevTools/WebSocket frames).
- Do not disable spectator-to-spectator chat or alter casual room (`chat:message` in `room.html`) behavior.
- Do not remove spectators from `matchRoom(pairingId)` (they still need `tmatch:moved2`, `tmatch:timer_sync`, `tmatch:presence`, `tmatch:ended`).

## Traps
- A seated player can have multiple sockets in `matchRoom(pairingId)` (`startMatch` auto-join + `tmatch:subscribe` across tabs). Using a separate spectator room avoids missing any player socket on emit.
- Verify behavior when a match has already ended (`tournamentGameMap.get(pairingId)` deleted by `_endMatch`) so `tmatch:chat_message` does not throw on a missing `match`.

## Why this way
Server-side room separation enforces anti-backseating at the transport layer while reusing `ChatHandler.handleMessage` verbatim. Rejected client-side hiding (bypassable) and rejected muting spectators entirely (requirement is hiding audience chat from players, not disabling audience chat). Knowledge notes: none.

## Done when
- Spectator chat in a live tournament match reaches spectators only and is never emitted to either seated player's socket(s).
- Player chat and system messages still reach both players and spectators; casual room chat unchanged.
- `npm test` green + real-browser pass (2 players + 1 spectator) confirms audience chat is hidden from players.
