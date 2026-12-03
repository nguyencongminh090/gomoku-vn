# 2026-12-03 17:07 — #524 admin.js pre-op backup: VACUUM INTO instead of TRUNCATE checkpoint + file copy
## Prompt
"Do #524" (Litestream continuous WAL replication); found while checking the item's checkpoint trap. #524 itself was dropped for a 12 h cron (#537); this fix stays.
## Root cause
`server/scripts/admin.js` backupDatabase() ran `wal_checkpoint(TRUNCATE)` then `copyFileSync(gomoku.db)`, assuming the WAL was
flushed. A reader holding a read transaction (cron `sqlite3 .backup`, a long query, Litestream) makes TRUNCATE wait the 5 s busy timeout, returns busy=1 and leaves the
WAL; the copy then lacks every WAL-only row. Measured (local drill, Litestream 0.5.18): TRUNCATE from a second process
took 5013 ms and stalled the app writer 4832-4938 ms (better-sqlite3 is sync → whole event loop).
## Fix
`server/db/backup.js` snapshotCopy(db, dest): `VACUUM INTO` a `.tmp`, chmod 600, rename (consistent snapshot incl. WAL, no
checkpoint). admin.js backupDatabase() uses it. App pragmas and the hourly PASSIVE checkpoint left alone (busy=0 under
Litestream). The copy was also of a live file the app may checkpoint into mid-copy. Branch feature/524-litestream.
## Verification
- Kept test server/tests/db-backup.test.js "snapshotCopy: includes WAL-only rows while another reader pins the WAL":
  asserts row in -wal is in the copy, < 1 s, mode 600, no .tmp. Mutation check: old TRUNCATE+copy body in snapshotCopy → red (5008 ms).
- Kept static test server/tests/no-truncate-checkpoint-524.test.js: no server code runs wal_checkpoint(TRUNCATE|RESTART) (guards admin.js).
- `npm test` full run before commit. admin CLI not run against a real DB (interactive, destructive commands).
