# F586 — Server must learn the page type when an SPA changes route
**Status:** ✅ DONE 2026-12-09 (server `page:set` on dev 25739fc9; v2 emit on feature/v2-spa 02acd909, not on dev)
**Area:** `server/socket/attachments.js`, `client-v2/src/socket.ts`
**From:** F580, 2026-12-09   **Depends:** F580 pass verdict

## Problem
`attachments` takes `page` from the handshake only. In the v2 SPA the socket outlives the route, so a tab that went lobby → room still counts as `lobby` (and the reverse) until it reconnects. `page` picks the one tab that plays a sound or follows a redirect, so the wrong tab can be chosen.

## Scope
1. A small event (or a field on `room:join`/`room:detach`) that updates `page` for this socket; same allowlist as the handshake.
2. v2 sends it on route change. v1 unchanged.
## Don't
- Do NOT derive room absence from `page`: attach/detach already decides that (F572).
## Done when
- Server test: one socket, lobby → room → lobby, `showsDm`/`isRoomPage` follow.
