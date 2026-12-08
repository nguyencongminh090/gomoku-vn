# 2026-12-08 11:44 — #573 DM with no sound in any tab; challenge redirect to a page that ignores it

## Prompt
Review finding 5: the sound tab is the visible one even when it cannot show DMs; `onSeated` can pick a tournament page.

## Root cause
The server chose one tab by visibility alone. It did not know the page type, and only the lobby loads `private-chat.js`.

## Fix
- `socket-client.js`: `auth.page` (room / tournament / tmatch, else lobby: the only other page with a socket, served at several URLs). `attachments.js`: `showsDm`, `opensRooms`; older clients without the field fall back to `roomPage` / `tmatchPairingId`.
- `PrivateChatHandler.deliverToRecipient` is the one DM fan-out for the socket and REST paths.
- `onSeated` picks a lobby or room page; none open = no redirect (the pages that were left ignored it anyway). `?v=` re-hashed.

## Verification
- `server/tests/multi-tab.test.js`: "the one chosen tab must be a page that handles the event"; `multi-tab-client.test.js`: page type per URL. Audible sound / OS notification not checked in a real browser. A user with no lobby tab open still gets no DM sound (as before F573).
- `npm test` 350 suites / 6,316 tests; e2e `session-eviction` + `room-attachment` 6/6 (Chromium, throwaway DB). Branch `feature/573-same-session-multi-tab`, not committed.
