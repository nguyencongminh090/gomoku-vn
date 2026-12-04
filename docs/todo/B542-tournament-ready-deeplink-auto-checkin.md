# B542 — `?ready=` deep link checks a player in without a click
**Status:** ✅ FIXED 2026-12-04 — hero click stores a sessionStorage intent; bare `?ready=` only focuses Sẵn sàng ([fix-log](../fix-log/2026-12-04-542-ready-deeplink-intent.md))
**Area:** client/js/tournament-detail.js (`handleDeepLink`), client/js/tournaments.js (next-match hero href)
**From:** automated security review of 61babde7 (#539), 2026-12-04   **Depends:** #539

## Problem
`tournament.html?id=<T>&ready=<pairingId>` emits `tournament:ready` on load, with no user gesture.
Anyone can post that link (chat, club, forum); a signed-in player who opens it is checked in for their
own Ready pairing, and if the opponent is already ready the auto-enter flow drops them into the match.
Scope of harm: only the victim's own pairing, only in its Ready window (no cross-user action).
## Scope
1. A URL param is only a focus hint: scroll to the pairing and focus/highlight its Sẵn sàng button.
2. Keep the one-tap hero: the hero click sets a same-origin `sessionStorage` intent (pairingId + ts, ≤30 s);
   the detail page checks in only when that intent matches, then clears it.
3. Regression test in `client/tests/tournament-detail-deeplink.test.js`: bare `?ready=` emits nothing.
## Don't
- Change the server `tournament:ready` handler or the `?report=` flow (opens a modal, no state change).
## Traps
- Cache-bust after edits. Fix branch `fix/*` off `dev` (code exists only on dev).
