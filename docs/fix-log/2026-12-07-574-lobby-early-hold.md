# 2026-12-07 17:21 — #574 Lobby misses `room:joined` on a fast connect

## Prompt
`do #574`

## Root cause
`index.html` opens the socket from `<head>` (`client/js/socket-early.js`, #145) so the handshake overlaps HTML parsing, while `client/js/lobby.js` is dynamically imported via deferred ES modules (`index-entry.js` → `lobby-entry.js` → `lobby.js`). On a fast connection, the server's on-connect `room:joined` arrives before `lobby.js` registers its listener and socket.io drops it, leaving an in-room player on the lobby. Unlike `room.html` (#393), the lobby never called `holdEvents()` / `releaseEvents()`.

## Fix
- `client/js/socket-early.js`: call `client.holdEvents()` immediately after `SocketClient.shared()` (guarded by `GvnLanding.isPublic` for the #549 signed-out landing, no-op when no session opened a socket, idempotent with `room-early-join.js` on `room.html`).
- `client/js/socket-client.js`: guard `onAny`/`offAny` availability in `holdEvents()`/`releaseEvents()` and update JSDoc.
- `client/js/lobby.js`: call `client.releaseEvents()` at the end of module evaluation once all lobby (and `rooms-h.js`) listeners are registered.
- Cache-bust: `node scripts/cache-bust.js --write` (11 files rewritten; `node scripts/cache-bust.js` prints OK).
- Left alone: server connect path (`SocketHandler.js`), single-socket invariant (#145), multi-tab room-pull behaviour (F573).
- Branch: `fix/574-lobby-early-hold` off `dev` (in isolated worktree `gomoku-vn-wt-574`).

## Verification
- Added 3 jsdom tests in `client/tests/socket-early-connect.test.js` (#574: `room:joined` before `lobby.js` loads navigates once + `session:me` live listener doesn't double-fire + hold detaches; slow connect after `lobby.js` loads navigates with `#rooms`; `#549` public landing creates no client and holds nothing).
- `npm test`: 346 suites, 6203 tests passed (incl. `cache-bust.js`, `room-early-socket.test.js`, `public-landing.test.js`).
- Real browser (Playwright Chromium against `server/index.js` + throwaway `GOMOKU_DB_PATH`): signed-out `/` shows public landing with no socket and 0 errors; guest creates room `#9XM`, navigates to `index.html` 3/3 times in same tab → bounced back to `room.html?id=%239XM` (~103–113 ms), 0 console/page errors.
- Not verified: production network / multi-tab case (tracked in F573).
