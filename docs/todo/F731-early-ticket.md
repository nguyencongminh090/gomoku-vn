# F731 — Ask for the first socket ticket in the page's head
**Status:** ✅ DONE 2026-12-26 on `feature/slow-link-backend`, merged to `dev`
**Area:** `public/js/early-ticket.js`, `server/v2/shell.js`, `SocketClient._ticket`
**From:** backend performance request, 2026-12-26   **Depends:** #631

## Problem
A page asks for its socket ticket only after the app's script has loaded and started. On a slow link the ticket is one more round trip through
Cloudflare that nothing else overlaps, on every full page load, before the board or the lobby is live.

## Scope
1. The first script of a signed-in page (small, own file, cached for good) sends the same `POST /api/socket-ticket`, for the route the app will take.
2. `_ticket()` uses the answer once, if it is for the right route and younger than 20 s; otherwise it asks by itself, at once.

## Don't
- Do not put the ticket into the HTML or accept the `gvn_n` nonce instead of it: a client that has only the cookie must not reach the handlers (#631).

## Traps
- Not `async`: then it runs only after the stylesheets and the first layout, 140 ms later on a phone CPU (measured), and most of the gain is gone.
- The script must have `?v=`: `public/js` is served immutable for a year.
- Route choice is written twice (head script and `SocketClient.directRoute()`); a vitest table keeps them equal. A mismatch only costs the early answer.
- Turnstile on: the head gets the 403 challenge and the app shows it, as before.

## Done when
- One ticket request per page load, sent before the app's script runs; session ready sooner, first paint at most 10-30 ms later on a phone CPU
  (numbers: `slow-links-and-overload`).
