# B607 — Hourly WAL checkpoint blocks the event loop (up to 85 ms)
**Status:** OPEN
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
Root cause is not yet proven, so no fix is pre-chosen. Knowledge: `docs/knowledge/observability-slo.md`.

## Done when
- Cause of the duration written here with numbers.
- Regression test kept for the chosen behaviour; fix-log entry.
- 24 h on prod with no checkpoint-related stall above 20 ms.
