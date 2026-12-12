# F631 — Wire-level gate against auto-play bots (socket move emit + board reads)
**Status:** ✅ DONE 2026-12-12 — [verification](../fix-log/2026-12-12-631-socket-ticket.md). Reversed 2026-12-12 (owner): Turnstile challenge is now opt-in via `TURNSTILE_ENABLED=true|1` (OFF by default) to avoid UX/reconnect/WebView friction; the single-use `POST /api/socket-ticket` + `gvn_t` ticket gate stays wired so Turnstile can be re-enabled with one env toggle (rotate the Turnstile secret before re-enabling, as it passed chat).
**Area:** server/socket/direct-route.js, server/middleware/auth.js, server/socket/SocketHandler.js, server/socket/handlers/{GameHandler,TournamentMatchHandler}.js, server/routes/auth.js (new `POST /api/socket-ticket`), client/js/socket-client.js, client-v2 socket layer
**From:** owner 2026-12-12 "chống bot thực hiện nước đi tự động và đọc dữ liệu bàn cờ từ socket"; research in features/anti-bot/ (research.md §6-8, planning.md)   **Depends:** — (behavioural layers L4-L7 are out of scope)

## Problem
A headless `socket.io-client` with only a session cookie (from `/api/auth/*`) can emit `game:move2`/`tmatch:move2` and read every board frame; `scripts/bot-tournament.js` proves it. No page-bound proof exists: the `gvn_sock` nonce is minted for any document-like GET with a valid session, and Turnstile is not in the repo.

## Scope
1. `POST /api/socket-ticket`: Turnstile verified server-side (hostname + action), returns a short-lived single-use ticket bound to session + route; rate-limit issuance.
2. Require the ticket for every new socket on BOTH paths: CF (`verifySocketToken` cookie branch) and direct (`engineMiddleware`, incl. `gvn_dt` cookie reconnects); fresh ticket per reconnect (time-limited challenge grant).
3. Gate board-bearing events too: `game:init`, `tmatch:init`, `game:resync`, `room:joined`, `game:swap2_state`, spectator join.
4. Move gate inside each shared `onMove` (GameHandler, TournamentMatchHandler) + `game:swap2_place`, so legacy `game:move`/`tmatch:move` are covered.
5. Hygiene: drop legacy `game:move`/`tmatch:move` once no client sends them; retire the legacy `auth.token` JWT branch; log (not block) handshakes missing `roomPage`. → done 2026-12-12 under #634 stage 1 (`game:move` dropped; the rest was already done).
6. Optional later: per-turn opaque token consumed with the move (replay protection); rotating WASM proof only if raw bots persist.

## Don't
- No behavioural/statistical detection, no auto-ban (FairPlayPresence posture), no keyed wire encoding (W3).
- Don't claim board secrecy: the client must render it. Stops headless clients only, not userscripts/screen readers.
- Don't use `crtt` or any client field as a trust input.

## Traps
- Direct route skips Cloudflare: a CF-only check leaves it open. `_usedNonces` is in memory (resets on restart).
- Reconnects (`socket-client.js` re-sends consumed nonce) must keep working; spectators and tournament sockets share the auth path.
- Guests, verified 2026-12-12: rated = guests EXCLUDED from rating (`RatingService.isRatedSetup` rejects any guest player; guests may still sit in a `ranked` room but it counts as friendly). Tournament = guests CAN register (`TournamentHandler.js:354` -> `registerPlayer` accepts `isGuest`, stored as `guestId`; `_registrationBlock` has no guest check; only team format and club-hosted organizer reject guests). Tournament games call no RatingService, but standings/prizes still matter. So: a tournament-bot path via guest exists today → either block guests in `registerPlayer` (owner said they should not play) or gate the ticket for guests too. Split out: F632 (forbid guest tournament register), owner decided 2026-12-12.
- JA3/JA4 is Enterprise-only on Cloudflare and shared across clients: signal only.
- Read `.claude/rules/diagnostic-page-sync.md` if the clock/diag sockets are touched.

## Why this way
Cheapest layer that raises the bar for the cheap bot class; see research.md §6-8 (agy + codex review agree W1 first, W3 skip).

## Done when
- A raw `socket.io-client` with a valid session cookie but no ticket is refused on CF and direct, and cannot read boards.
- Real browser: play, reconnect, spectate, tournament match all work (real-browser pass).
- Backend tests + jsdom tests + a regression test that `scripts/bot-tournament.js`-style client is rejected.
