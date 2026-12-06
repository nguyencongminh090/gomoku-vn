# 2026-12-06 23:20 — #565 tournament room clock counts the wrong side
## Prompt
"Time Manager in Tournament Room has bug. Count wrong side, ..."
## Root cause
Server TimerManager black/white = seats (player1/player2, PairingLifecycle.markReady + 5 call sites in TournamentMatchHandler); engine, tmatch-match.js clockKey and moved-codec use stone colour. startMatch swaps seats on odd games and openings assign colours later (tmatch never called remapForSwap2). Also activeColor always started 'black' = player1 even when player2 moves first.
## Fix
timerSlotFor(engine,userId) (colour; first mover while colours unassigned); startMatch rebinds blackPlayerId/whitePlayerId to first/second entry and activeColor='black'; remapClockForOpening on swap2_choice done; all switchTurn/refresh/addTime sites use timerSlotFor.
## Verification
4 new jest cases (#565) in TournamentMatchHandler.test.js: 3 fail without the fix, pass with it.
