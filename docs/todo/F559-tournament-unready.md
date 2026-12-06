# F559 — Tournament: let a player cancel their check-in ("huỷ sẵn sàng")
**Status:** DONE 2026-12-06 (uncommitted; tests: server/tests/tournament-unready-559.test.js; presentInWindow kept on cancel, same as TTL lapse)
**Area:** server/managers/tournament/PairingLifecycle.js, TournamentManager.js, socket/handlers/TournamentHandler.js, client tournament pairing UI + i18n
**From:** user question 2026-12-06 "khi user đã nhấn sẵn sàng, có thể rút lại không?"   **Depends:** — (builds on #555 check-in TTL)

## Problem
`tournament:ready` only adds to `pairing.readyPlayers` (`markReady`); no inverse event. A check-in can only
lapse by TTL (`TOURNAMENT_CHECKIN_TTL_MS`, 10 min) or be undone by withdrawing from the whole tournament
(forfeits every pairing). Once both are ready the game starts, so the window to cancel is only while the
opponent has not checked in.

## Scope
1. `PairingLifecycle.unmarkReady(pairing, entryId)`: only in state `Ready`; delete from `readyPlayers` + `readyAt`; error if not checked in.
2. `TournamentManager.unmarkPairingReady` + re-track the deadline (`_trackPairingDeadline`), persist, emit pairing changed.
3. Socket `tournament:unready` via `pairingAction` in TournamentHandler.
4. Client: "Huỷ sẵn sàng" button while own check-in is live and opponent not ready; i18n vi+en.

## Don't
- Don't allow it once state is `InProgress` (both ready) or after the game started.
- Don't clear `presentInWindow` (#555 walkover claim) without deciding it: see Traps.

## Traps
- `presentInWindow` keeps the walkover claim after a check-in lapses; cancelling must not let a player cancel-and-claim or lose a claim unfairly.
- Ready-then-cancel spam: consider a cooldown or leave unlimited since TTL already bounds it.

## Why this way
Mirrors the existing casual-room `room.btn_unready`. Rejected: shortening the TTL (does not give control). Knowledge notes: none.

## Done when
- Backend tests: unready in Ready state, rejected when InProgress/not checked in/non-participant, deadline re-tracked.
- jsdom test for the button; real-browser pass.
