# B720 — The room-update burst test fails on a loaded machine
**Status:** ✅ FIXED 2026-12-24 (see fix-log)
**Area:** server/tests/room-update-delta.test.js (`a 40-room burst is flushed in chunks…`, #388)
**From:** user "ghi item test room-update-delta fail khi máy tải nặng", full gate of the `ui/binary-settings` merge, 2026-12-24   **Depends:** —

## Problem
The burst test uses real timers, busy-waits 1 ms per room and sleeps a fixed `DEBOUNCE_MS + 150` (230 ms). With build, jest and
vitest in parallel (load 12.8 on 8 cores) only 32 of 40 rooms flushed, and the two `clearRoomUpdateSnapshot` tests after it
failed too (`lastPayload` reads `undefined`): 3 failed, 5012 passed. The same file alone: 24/24; full jest alone: 5015/5015.
Reproduce: make the busy-wait 10 ms per room → the same three failures. Not seen in CI, but it can turn CI red.

## Scope
1. Wait until all 40 rooms are emitted (poll, generous timeout) instead of sleeping a fixed time.
2. Leave no drain pending when the test ends, also when it fails, so it cannot take the next tests with it.

## Don't
- Do not change `ROOM_UPDATE_FLUSH_BUDGET_MS` or the drain in `server/socket/state.js`: the product is not at fault.
- Do not drop the "another callback ran between room flushes" assertion, and do not add retries.

## Traps
- The cascade is probably the leftover drain: `_armRoomUpdateFlush` returns early while `_roomUpdateImmediate` or the timer is
  set (read from the code, not proven). Raising the sleep alone leaves that in place.

## Done when
- The file passes with 10 ms of work per room, and a forced failure in the burst test leaves the other tests green.
