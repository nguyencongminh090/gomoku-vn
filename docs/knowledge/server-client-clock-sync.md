---
name: server-client-clock-sync
description: How the room's client clock is anchored to the server clock (offset, half-RTT EMA, display-only transit shave, jitter damping, ready-deadline) and which values may never decide a timeout.
domain: gomoku-vn
tags: timer,clock-sync,latency,jitter,serverNow,ready-deadline
apply_when: "Before touching timer display, timer:sync, clockOffsetMs/serverNow(), halfRttMs, readyDeadline countdowns, or any client code comparing a server epoch to Date.now()"
sources: "2026-08-04 TODO #37 (Swap2 timer), 2026-08-08-todo-76-tournament-ready-auto-enter, 2026-08-28-todo-165-timer-transit-delay-compensation, 2026-08-28-todo-166-timer-delay-mobile-players-strip, 2026-08-28-todo-168-diagnostic-latency-page, 2026-08-28-todo-169-timer-clock-display-jitter, 2026-08-29-todo-170-ready-deadline-server-clock; TODO #37/#76/#165/#166/#168/#169/#170"
last_reviewed: 2026-12-22
confidence: high
---
# Server vs client clock sync

## Why this note exists
The displayed clock was wrong in three different ways on three different layers: constant "extra d seconds" (#165, packet transit), 1 s stutter on jittery links (#169, rounding flip), and a ready countdown off by the client's wall-clock skew (#170, no server anchor existed yet). Each looked like "timer display bug".

## Facts and rules
1. The server (`TimerManager`) is the sole clock authority. Nothing client-side may decide a timeout; client values are display compensation only.
2. `clockOffsetMs = serverTime - Date.now()`, computed by `TimerSyncCore.clockOffsetMs(serverTime, Date.now())` in `client-v2/src/shared/js/timer-sync-core.js`. The client clock is one class, `RoomClock` (`client-v2/src/clock.ts`), used by casual rooms **and** tournament matches; it takes every formula from the core (`timer-sync-conformance.test.js` guards that). Never hand-copy one.
3. Compare a server epoch only with `clock.serverNow()` (= `Date.now()` + offset), called at the time of use, never with `Date.now()`.
4. `clockOffsetMs` keeps pure-skew semantics: transit delay is NOT folded in. `deadline`, `serverNow()` and the turn watchdog therefore do not move with the display shave.
5. Half-RTT estimate `halfRttMs` comes from the `game:move2` / `tmatch:move2` ack (`clock.rtt()`), EMA alpha 0.5 (`halfRttEma`). socket.io engine ping/pong is unusable (heartbeat is server-initiated). Measure on accepted or rejected acks; not on ack timeout; drop samples over 30 s (`RTT_SAMPLE_MAX_MS`).
6. Transit shave: `transitDelaySec` clamped at 8 s (`TRANSIT_CLAMP_MS`). Subtract it only from the displayed value of the running clock (in `refresh()` and the opening value in `sync()`). A stopped/paused clock shows the exact server value, unshaved.
7. Whole-second shave uses `displayShaveSec(halfRttMs, prevShaveSec)` with hysteresis `SHAVE_HYSTERESIS_SEC = 0.25` (a quarter of the 1000 ms tick; provisional, derived from the tick not from one sample). The 1-arg form must stay equal to plain `Math.round(transitDelaySec())` for `/diag` parity.
8. `RoomClock.clamped()`: a running clock never jumps UP within a turn. Reset on turn change, unpause, or a deadline pushed out by more than `TIME_GRANTED_MARGIN_MS` (2000). Accepted tradeoff: after a real RTT spike the clock may hold 1-2 s.
9. The optimistic move freezes my clock and runs the opponent's through `clock.predict(side)`, which refreshes from the deadline first. The next `sync()` clears it.
10. On `visibilitychange` (visible) and window `focus`, `onReturn()` in `room-store.ts` requests a resync (debounced 1 s, only while the game is ongoing; casual rooms only). Never re-apply an old `lastSync`: its `serverTime` is stale.
11. Ready window: the server stamps `serverTime` in `serializeRoom()` and `_emitRoomUpdate()`; `clock.serverTime()` folds it on `room:joined` / `room:updated`, and the ready countdown runs against `serverNow()`. Before this, `timer:sync` did not exist until a game ran, so `serverNow()` was `Date.now()`.
12. The clock paints itself into elements registered with `clock.bind(side, view)`, outside Preact. Fix display in `paint()`, not per surface.
13. Timer slots are `black`/`white`, but colours are unassigned during an opening and seats swap on odd tournament games. Pick a slot only through `timerSlotFor(engine, userId)` and call `remapClockForOpening()` at **every** way an opening can end (`TournamentMatchHandler`, #565, #565b).
14. Swap2 timer: `TimerManager.remapForSwap2()` re-maps placeholder colours without discarding spent time (#37).
15. Tournament match clock starts server-side when both players are ready; the client auto-enters (#76) so the later clicker is not charged.

## Symptom -> real cause -> fix
| Symptom | Real cause | Fix |
|---|---|---|
| Clock jumps 13s->10s per move on VPN | `timer:sync` transit `d` not in offset; display always `d` high | half-RTT shave on display only (#165) |
| Clock stutters 1 s on 3G | EMA straddles .5 rounding point | hysteresis + monotone clamp (#169) |
| Ready countdown shows 0 early / starts ~23 | `Date.now()` vs server epoch; no anchor pre-game | `serverTime` on room payloads (#170) |
| "Just swap to serverNow()" did nothing | offset only set by `timer:sync` | stamp the payload first |

## Verify before calling it fixed
- `node scripts/cache-bust.js` prints OK (per-file content-hash `?v=` since #265).
- Run `npm test`; the conformance and `timer-sync-core` suites must stay green.
- Inject a noisy `halfRttMs` series and assert the displayed sequence, not "no throw".
- Test with a client clock skewed several seconds (the #170 case was about -8.4 s).
- Real latency cannot be forced via CDP (Chromium limit); use `/diag` samples, or `localStorage.gvn_timer_debug = '1'` logs.

## Do not use when
Server timeout logic, lobby/tournament scheduling in whole hours, or non-clock reconnect issues.

## Related
- `.claude/rules/diagnostic-page-sync.md` (diag/room coupling; do not duplicate)
- `realtime-reliability-resync.md`, `broadcast-fanout-perf.md`
- TODO #167 (server-side lag refund, not done as of the sources)
