# F632 — Forbid guests from registering in tournaments
**Status:** ✅ FIXED 2026-12-12 — server rejects guests (`GUEST_FORBIDDEN`), UI shows log-in state; merged to dev 22f042e7. Closed by owner; real-browser pass and prod count of existing guest entries not verified. [fix-log](../fix-log/2026-12-12-632-forbid-guest-tournament-register.md)
**Area:** server/managers/tournament/TournamentManager.js (`registerPlayer`), server/socket/handlers/TournamentHandler.js:354, client/js/tournament-detail.js (register button), client-v2 tournament pages
**From:** owner 2026-12-12 "Cấm guest đăng ký tournament" (found while researching F631: guests currently CAN register)   **Depends:** — (related: F631)

## Problem
`tournament:register` -> `registerPlayer` accepts `isGuest` users and stores them as `guestId` entries. `_registrationBlock` has no guest check; only team format and club-hosted organizer reject guests. Guests can therefore enter tournament standings/prizes, and a bot can do it with a free guest session.

## Scope
1. `registerPlayer`: reject guests with `{ error, code: 'GUEST_FORBIDDEN' }` (same code as `middleware/guest-guard.js`), before the ALREADY_REGISTERED loop.
2. UI: guests see a "log in to register" state instead of the Register button (v1 `tournament-detail.js`, v2 equivalent); i18n key, no hardcoded text.
3. Existing guest entries in `draft` tournaments: check how many exist on prod (read-only) and decide: leave (they already play) or drop; started tournaments untouched.

## Don't
- Don't touch guest-linked history rows (`tournament_players.guest_id`, `TournamentManager.js:102-138`): old tournaments must still load.
- Don't block guests from spectating tournaments.

## Traps
- Other join paths may exist (auto-queue #561, reschedule, invite): grep every `registerPlayer` / entry-creation caller, not only the socket handler.
- Guest userId starts with `guest_` and `isGuest` can be false-y on odd sessions: use `isGuestUser` from `guest-guard.js`.

## Why this way
Matches the owner's rule (guests play neither rated nor tournament); server enforces, UI only reflects.

## Done when
- Backend test: guest `registerPlayer` -> `GUEST_FORBIDDEN`; member still registers.
- jsdom test for the guest UI state; real-browser pass as guest and as member.
