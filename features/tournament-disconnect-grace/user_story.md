# Tournament room: pause the clock on disconnect (room parity)
**Asked:** 2026-12-06, "Có thể fix theo phòng thường" → chosen scope "Dừng đồng hồ + ngân sách chờ".
Not authorization to implement; see [planning](planning.md).

## Today
- Normal room (`DisconnectHandler.startDisconnectGrace`, #494): disconnect stops the clock (`timer.stop()`), emits
  `game:interrupted` with the paused `timerSync`, one cumulative grace budget per player per game; return resumes
  (`timer.start()`), budget out = loss.
- Tournament match (`TournamentMatchHandler`): `disconnecting` only updates presence. The clock keeps running, no
  budget, no interrupted state. Reconnect gets `tmatch:init`/`tmatch:subscribe` with `getSync()`.

## Stories
1. As a player whose connection drops, my clock pauses for a bounded grace time so a flaky link is not an instant loss.
2. As the opponent, I see "opponent disconnected" with a countdown and a paused clock.
3. As an organizer, grace is capped (cumulative per game) so a disconnect cannot stall a round.

## Hard constraints
- Clock slots are stone-colour keyed (#565); pause/resume must not touch the slot mapping.
- Grace-out result goes through `_handleTimeout`/`_endMatch` like a timeout (series + standings stay consistent).
- Interaction with #558 (15-min absence between games) and tournament round deadlines must be decided first.
