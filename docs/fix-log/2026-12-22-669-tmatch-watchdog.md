# 2026-12-22 17:07 — #669 Tournament match recovers from a lost move broadcast
## Prompt
`/check TODO` → "làm #669, viết test tái hiện trước".
## Root cause
`tmatch-store.ts` re-subscribed only on a `moveCount` gap, a failed retry, an ack ahead of its broadcast or a reconnect. A lost
`tmatch:moved2` with the socket up leaves the waiting player believing it is not their turn, so none of those happen (the #154
deadlock, never ported to matches). Reproduced by two vitests that failed before the change.
## Fix
- `turn-watchdog.ts`: turn watchdog, move-confirm timer and return-to-tab resync, shared by both stores. Room timings unchanged.
- Matches resync with `tmatch:subscribe`; only a seated player arms the watchdog.
- That path is a full load, so `onInit` keeps the draw offer and opening preview of an unchanged position, and a
  `NO_ACTIVE_MATCH` answering a resync sent just before the game ended no longer leaves the result screen.
- `onMoved` now drops the draw offer, as the server does when a move lands (otherwise a resync would keep a dead one).
## Verification
jest 5013, vitest 616, typecheck, client build, cache-bust OK. Chromium e2e: new `tournament-watchdog-resync.spec.ts` passes and
fails with the match watchdog disabled; room watchdog, ack resync and auto-queue specs pass. Not run: Firefox/WebKit, phone.
