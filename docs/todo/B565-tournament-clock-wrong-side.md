# B565 — Tournament room clock counts the wrong side
**Status:** ✅ FIXED 2026-12-06 (branch fix/565-tournament-clock-side, not merged)
**Area:** server/socket/handlers/TournamentMatchHandler.js, server/tests/TournamentMatchHandler.test.js
**From:** user report "Time Manager in Tournament Room has bug. Count wrong side", 2026-12-06   **Depends:** #560

## Problem
Clock slots black/white were player1/player2 seats on the server, but stone colour on the page and in moved-codec.
They agree only when player1 holds BLACK (game 1, no opening swap).
## Scope
1. Slots follow stone colour; opening placeholder = first mover until colours resolve (remapForSwap2).
## Don't
- No client change (it already reads colour).
## Done when
- Odd game: black slot = player2, first move runs player2's clock; time request lands on own colour; Swap2 remaps.
