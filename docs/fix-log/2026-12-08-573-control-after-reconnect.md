# 2026-12-08 11:44 — #573 Network blip loses game control

## Prompt
Review finding 1: a controlling tab that reconnects after its old socket is gone is view-only; its move gets `NOT_CONTROLLING_TAB`.

## Root cause
`game-control.js` stored only the controlling socket. On disconnect a sibling became the full owner and nothing remembered which tab had played. `transferOnReconnect` only covers an old socket that is still connected.

## Fix
- `game-control.js`: each board + user keeps ordered claims (clientId + sessionId) of controllers that dropped. `ensureController` gives control back to a claiming tab and tells the stand-in `controlling:false`; `takeOver` ("Play here") voids all claims; a detach leaves none.
- Ordered list, not one entry: an outage drops every tab and they return in any order.
- `DisconnectHandler.startAbsence/startDisconnectGrace` no longer clear the user from the board (the caller already released the socket): that wiped the claims when all tabs dropped.

## Verification
- `server/tests/multi-tab.test.js`: "control after the controlling tab drops and reconnects" for room, rated room and tmatch (5 cases each); new drop step in `e2e/session-eviction.spec.ts`. A move made in the stand-in tab does not keep control there, only "Play here" does.
- `npm test` 350 suites / 6,316 tests; e2e `session-eviction` + `room-attachment` 6/6 (Chromium, throwaway DB). Branch `feature/573-same-session-multi-tab`, not committed.
