# 2026-12-11 04:48 — #607 Hourly WAL checkpoint blocks the event loop
## Prompt
"do #607"
## Root cause
better-sqlite3 is synchronous and the checkpoint ran on the game thread. With `synchronous=NORMAL` commits never
fsync, so each hourly checkpoint pays the disk syncs: VPS scratch DB, 230 pages, 0.9 ms without sync vs 18 ms
with; prod up to 85 ms. Page copy and `PRAGMA optimize` (max 9 ms) are minor.
## Fix
New `server/db/checkpoint.js`: hourly unref'd timer, one worker per run with its own connection, PASSIVE only,
result logged. `connection.js` keeps `optimize` (depends on that connection's query history) and the default
`wal_autocheckpoint` as a safety net. Branch `fix/607-wal-checkpoint-worker` off `dev` (entry not on `main`).
## Verification
- `server/tests/wal-checkpoint-worker-607.test.js` (4 tests); `npm test` 363 suites / 7072 tests green.
- VPS scratch dir, 12 runs, commits every 3 ms (median / max): inline main-thread stall 25.8 / 39.6 ms, commit
  5.6 / 10.3 ms; worker per run 1.9 / 10.9 ms, commit 0.4 / 2.1 ms. Idle baseline 1.4 / 1.5 ms.
- `checkpoint.js` itself, VPS scratch dir, same setup: stall 2.0 / 3.0 ms, commit 0.4 / 1.7 ms (inline 20.9 / 26.4,
  4.6 / 6.8).
- Caveat: with a busy `setImmediate` probe (main thread pins one of 2 vCPU) starting any worker, even an empty
  one, stalls about 40-50 ms (long-lived worker: median 5.5). A saturated server could see that once an hour;
  a long-lived worker is the follow-up if prod shows it.
- Not verified: prod after deploy (24 h of event-loop delay).
- Prod check 2026-12-13 (read-only, window 6.3 h since the #636 restart, ~6 hourly runs): no `wal_checkpoint` slow-query
  line after deploy (477 before); worker runs 17-24 ms, busy=0; `/metrics` event loop p99 1.28 ms, max 17.46 ms
  (under 20 ms, not attributed to the checkpoint); slo.ok. Only 6.3 h, not 24 h: closed by the owner's decision.
