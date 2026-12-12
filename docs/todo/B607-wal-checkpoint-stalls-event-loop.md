# B607 — Hourly WAL checkpoint blocks the event loop (up to 85 ms)
**Status:** ✅ DONE 2026-12-13 — on prod (e323ea6f). Closed on 6.3 h of prod evidence, not the 24 h asked; owner accepted
**Area:** `server/db/connection.js` (`walTimer`), `server/db/slow-query.js`
**From:** prod performance measurement, 2026-12-10   **Depends:** —

## Problem
better-sqlite3 is synchronous. VPS error log: `PRAGMA wal_checkpoint(PASSIVE)` has 472 slow-query entries,
p50 16 ms, max 85 ms (only runs over 5 ms are logged, so these figures skew high). A move arriving in that
window waits that long; the move SLO is 20 ms p99. Not checked: whether any breach shows in `/metrics`
(sampled 7 min after a restart, before the first hourly run). DB 6.5 MB, WAL 152 kB at sampling time.

## Scope
1. Measure first: time the checkpoint and `PRAGMA optimize` separately, with WAL size, and find how many pages
   each run moves. Confirm the cost (page copy, fsync, VPS disk) before choosing a fix.
2. Choose by that result: drop the timer and rely on `wal_autocheckpoint`; run it more often with less work;
   or run it in a worker thread on its own connection.
3. Re-measure on prod over at least 24 h (read-only).

## Don't
- No `wal_checkpoint(TRUNCATE|RESTART)` (F524, `server/tests/no-truncate-checkpoint-524.test.js`).
- No load generation on prod; no `synchronous` change without stating the durability cost.

## Traps
- `wal_autocheckpoint` also runs inside a COMMIT on the main thread, so removing the timer can only move the stall.
- Metrics counters reset on restart: `slo.ok` right after a deploy proves nothing.

## Why this way
Cause (2026-12-11): the connection is `synchronous=NORMAL`, so the checkpoint is where fsyncs are paid. VPS
scratch DB, 230 pages: 0.9 ms without sync, 18 ms with (15 pages: 0.1 vs 10.4). Prod WAL high water 935 kB;
`optimize` over 5 ms only 5 times, max 9 ms. Chosen: one worker per run. Rejected: autocheckpoint only (fsyncs
move into a move's COMMIT, more pages); more often (fsync floor stays); long-lived worker (little gain).

## After deploy (step 3)
`[DB] WAL checkpoint {ms,…}` in the out log gives duration/pages. The worker is not wrapped by slow-query, so
missing slow-query lines prove nothing: read event-loop delay from `/metrics` across the hourly minute.

## Done when
- Cause of the duration written here with numbers.
- Regression test kept for the chosen behaviour; fix-log entry.
- 24 h on prod with no checkpoint-related stall above 20 ms.
