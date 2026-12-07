# B574 — Lobby misses `room:joined` on a fast connect: no return to the running game
**Status:** ✅ FIXED 2026-12-07 (`fix/574-lobby-early-hold`, `docs/fix-log/2026-12-07-574-lobby-early-hold.md`)
**Area:** `client/js/{socket-early,lobby,socket-client}.js`, `client/index.html`
**From:** F572 browser pass, 2026-12-07   **Depends:** —

## Problem
A player in a room who opens `index.html` should be sent back into it (#422, `lobby.js` `room:joined`). The server sends `room:joined` at connect, but `socket-early.js` connects before `lobby.js` registers the listener and the event is lost. Measured on `dev` 7517efcc, localhost: event at 34 ms, listener at 89 ms; the page stayed on the lobby. A slow connect probably hides it (not measured on production). Mid-game the player is then absent until they open the room themselves.

## Scope
1. Hold early events on the lobby as the room page does (`holdEvents()` / `releaseEvents()`, #393), released once `lobby.js` has its listeners.

## Don't
- Change the server's connect path or add a second socket (#145).

## Traps
- A public landing page (#549) has no client: guard it.
- With the bounce working, a second lobby tab is pulled into the room: F573 decides that case.

## Why this way
Same race and same fix as #393. Notes: `docs/knowledge/realtime-reliability-resync.md`.

## Done when
- jsdom test: `room:joined` received before `lobby.js` loads still navigates.
- Browser: room, then `index.html` in the same tab → back in the room.
