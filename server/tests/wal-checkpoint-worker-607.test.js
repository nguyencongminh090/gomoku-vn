'use strict';

/** #607: the checkpoint's fsyncs must not run on the game thread. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { runCheckpoint, startCheckpointScheduler } = require('../db/checkpoint');
const logger = require('../utils/logger');

describe('WAL checkpoint worker (#607)', () => {
  let dir, file, db;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-ckpt-'));
    file = path.join(dir, 'live.db');
    db = new Database(file);
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE t(x BLOB)');
    for (let i = 0; i < 50; i++) db.prepare('INSERT INTO t VALUES (randomblob(3000))').run();
  });
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  test('copies the WAL pages while this thread keeps running and writing', async () => {
    let done = false;
    const pending = runCheckpoint(file).then((r) => { done = true; return r; });
    expect(done).toBe(false);
    db.prepare('INSERT INTO t VALUES (1)').run();
    const r = await pending;
    expect(r.busy).toBe(0);
    expect(r.checkpointed).toBeGreaterThanOrEqual(50);
    expect(db.prepare('SELECT COUNT(*) c FROM t').get().c).toBe(51);
  });

  test('rejects instead of creating a database when the file is missing', async () => {
    const missing = path.join(dir, 'none.db');
    await expect(runCheckpoint(missing)).rejects.toThrow(/unable to open/);
    expect(fs.existsSync(missing)).toBe(false);
  });

  test('the scheduler logs each run', async () => {
    let tick;
    const real = global.setInterval;
    const spy = jest.spyOn(global, 'setInterval').mockImplementationOnce((fn) => { tick = fn; return real(() => {}, 1e9); });
    const info = jest.spyOn(logger, 'info').mockImplementation(() => {});
    const timer = startCheckpointScheduler(file);
    try {
      tick();
      for (let i = 0; i < 200 && !info.mock.calls.length; i++) await new Promise((r) => setTimeout(r, 20));
      expect(info).toHaveBeenCalledWith('[DB] WAL checkpoint', expect.objectContaining({ busy: 0 }));
    } finally { clearInterval(timer); spy.mockRestore(); info.mockRestore(); }
  });

  test('the shared connection never checkpoints by itself', () => {
    const src = fs.readFileSync(path.join(__dirname, '../db/connection.js'), 'utf8');
    expect(src).not.toMatch(/pragma\([^)]*wal_checkpoint/);
  });
});
