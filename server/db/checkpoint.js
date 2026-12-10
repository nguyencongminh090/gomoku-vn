'use strict';

/**
 * db/checkpoint.js — hourly WAL checkpoint in a worker thread (#607).
 *
 * The connection runs synchronous=NORMAL, so commits do not fsync and the checkpoint is where the disk
 * syncs are paid (VPS, 230 pages: 0.9 ms without them, 18 ms with; prod up to 85 ms). On the game thread
 * that delays every move in the window. The worker opens its own short-lived connection to the same file —
 * the one allowed exception to "one connection" (it runs this pragma only). This file is also the worker.
 *
 * PASSIVE only (F524). It takes no write lock, so the game thread keeps writing meanwhile.
 */

const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const TAG = 'wal-checkpoint';

if (!isMainThread && workerData?.tag === TAG) {
  try {
    const db = new (require('better-sqlite3'))(workerData.dbPath, { fileMustExist: true });
    const t0 = process.hrtime.bigint();
    const [r] = db.pragma('wal_checkpoint(PASSIVE)');
    parentPort.postMessage({ ms: +(Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1), ...r });
    db.close();
  } catch (err) {
    // As text: a SqliteError loses its message and stack when cloned across threads.
    parentPort.postMessage({ error: String(err.stack || err) });
  }
}

/** One checkpoint off the calling thread. Resolves to {ms, busy, log, checkpointed} (log/checkpointed = WAL pages). */
function runCheckpoint(dbPath) {
  return new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { tag: TAG, dbPath } });
    w.unref(); // like the timer: never keeps a script or test alive
    let result = null;
    w.once('message', (m) => { result = m; });
    w.once('error', reject);
    w.once('exit', (code) => {
      if (result && !result.error) resolve(result);
      else reject(new Error(result?.error || `checkpoint worker exited (${code}) with no result`));
    });
  });
}

/** Start the unref'd hourly timer. Failures are logged and retried next tick. */
function startCheckpointScheduler(dbPath, { intervalMs = 60 * 60 * 1000 } = {}) {
  const logger = require('../utils/logger'); // not at the top: the worker has no use for it
  const timer = setInterval(() => {
    runCheckpoint(dbPath)
      .then((r) => logger.info('[DB] WAL checkpoint', r))
      .catch((err) => logger.error('[DB] WAL checkpoint failed:', err));
  }, intervalMs);
  timer.unref();
  return timer;
}

module.exports = { runCheckpoint, startCheckpointScheduler };
