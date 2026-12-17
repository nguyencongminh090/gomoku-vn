'use strict';
// #647: a reboot stops a pm2 that was started over SSH together with its login-session scope, which sends SIGTERM and
// SIGHUP. With no SIGHUP handler Node died before the graceful drain ran. Boots the real server and signals it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SERVER = path.join(__dirname, '../index.js');

describe('server shutdown signals (#647)', () => {
  let dir;
  let child;
  let out;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-signals-'));
    out = '';
  });
  afterEach(() => {
    if (child) child.kill('SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // Resolves once the server listens; `exited` settles with how the process ended.
  async function boot() {
    child = spawn(process.execPath, [SERVER], {
      // Built from scratch so nothing from this shell leaks in; NODE_ENV=test skips .env.
      env: {
        PATH: process.env.PATH,
        JEST_WORKER_ID: process.env.JEST_WORKER_ID, // db/connection.js then refuses the real DB file
        NODE_ENV: 'test',
        JWT_SECRET: 'test-only-secret',
        GOMOKU_DB_PATH: path.join(dir, 'test.db'),
        DRAIN_SNAPSHOT_PATH: path.join(dir, 'room-snapshot.json'),
        GRACEFUL_DRAIN: '1',
        PORT: '0',
        METRICS_PORT: '0',
        LISTEN_HOST: '127.0.0.1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
    await new Promise((resolve, reject) => {
      const read = (chunk) => { out += chunk; if (out.includes('[Server] Play3CR listening')) resolve(undefined); };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      exited.then(() => reject(new Error(`server exited before listening:\n${out}`)));
    });
    return { exited };
  }

  // Queued while the process is stopped, so both are pending before it can handle either one, however the test
  // runner is scheduled. systemd likewise wakes a stopped process to deliver them.
  test.each([
    ['SIGTERM + SIGHUP (reboot of a pm2 started over SSH)', ['SIGTERM', 'SIGHUP']],
    ['SIGHUP alone', ['SIGHUP']],
  ])('%s drains once and exits by itself', async (_label, signals) => {
    const { exited } = await boot();
    child.kill('SIGSTOP');
    for (const s of signals) child.kill(/** @type {NodeJS.Signals} */ (s));
    child.kill('SIGCONT');

    expect(await exited).toEqual({ code: 0, signal: null });
    expect(out.match(/\[Drain\] 0 ongoing game\(s\) saved/g)).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'room-snapshot.json'), 'utf8')).rooms).toEqual([]);
  }, 30000);
});
