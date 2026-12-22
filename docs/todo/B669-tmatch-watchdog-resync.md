# B669 — Tournament match has no turn/confirm watchdog and no return-to-tab resync
**Status:** ✅ FIXED
**Area:** `client-v2/src/tmatch-store.ts`, `client-v2/tests/tournament-match.test.tsx`, `e2e/`
**From:** docs/skills refresh 2026-12-22 (code reading, **not reproduced**)   **Depends:** —

## Problem
`room-store.ts` recovers from a lost move broadcast with the turn watchdog, the move-confirm timer (#154) and a resync in `onReturn()`.
`tmatch-store.ts` has none of the three. It re-subscribes only on a `moveCount` gap, a failed retry, an ack ahead of its broadcast, or a reconnect.
If the opponent's `tmatch:moved2` is lost while the socket stays up, the next move is mine and I cannot see it is my turn, so no gap ever
appears: the board stays stale until a reload, a reconnect or my timeout (the #154 deadlock).

## Scope
1. Reproduce first: a vitest that drops one `tmatch:moved2`, and assert the board never recovers today.
2. Turn watchdog, confirm timer and return-to-tab resync for matches, calling `resubscribe()`.
3. Prefer one shared helper used by both stores over a second copy of the constants and backoff.

## Don't
- Change the server, the wire events or the room timings.

## Traps
- `resubscribe()` runs the full `tmatch:subscribe` path, not a light `game:resync`: check what repeating it does to presence, the
  disconnect grace (#566, #567) and the controlling tab before calling it from a timer.
- Arm only when it is not my turn, and not while the clock is paused for a grace period. Viewers have no turn of their own.
- Openings (Swap2/Renju) have their own state event; `gs.currentTurn` alone does not say who must act.
- The watchdog must fire before the stuck player's own timeout (`docs/knowledge/realtime-reliability-resync.md`, rule 12).

## Why this way
Casual rooms already run this design; #609 → #610 and #472 show that one-sided fixes come back as match bugs.

## Done when
- The dropped-broadcast test passes, the room watchdog tests are unchanged, and an e2e like `turn-watchdog-resync.spec.ts` covers a match.
- Rule 12 of the realtime note no longer says "Casual rooms only".
