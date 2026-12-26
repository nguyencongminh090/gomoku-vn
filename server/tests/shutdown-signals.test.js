'use strict';
// #647: a reboot stops a pm2 that was started over SSH together with its login-session scope, which sends SIGTERM and
// SIGHUP. With no SIGHUP handler Node died before the graceful drain ran. Boots the real server and signals it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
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
  async function boot({ port = 0 } = {}) {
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
        PORT: String(port),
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

  // #729: cloudflared drops an idle origin connection after 90 s and Caddy after 2 min. Node must keep it longer, or it
  // closes one just as the proxy puts the next request on it. Such a parked connection must not hold up a deploy.
  test('an idle proxy connection outlives the proxies, and does not delay the shutdown', async () => {
    const port = await new Promise((resolve) => {
      const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const { port: free } = /** @type {net.AddressInfo} */ (probe.address());
        probe.close(() => resolve(free));
      });
    });
    const { exited } = await boot({ port });
    const proxy = net.connect(port, '127.0.0.1');
    let answer = '';
    await new Promise((resolve, reject) => {
      proxy.on('error', reject);
      proxy.on('data', (d) => { answer += d; if (answer.includes('{"status":"ok"}')) resolve(undefined); });
      proxy.write('GET /healthz HTTP/1.1\r\nHost: x\r\n\r\n');
    });
    expect(answer).toMatch(/^Connection: keep-alive$/mi);
    expect(Number(answer.match(/^Keep-Alive: timeout=(\d+)/mi)?.[1])).toBeGreaterThan(120);

    const t0 = Date.now();
    child.kill('SIGTERM');
    expect(await exited).toEqual({ code: 0, signal: null });
    expect(Date.now() - t0).toBeLessThan(5000); // pm2 kills after kill_timeout; the drain needs that time for itself
    proxy.destroy();
  }, 30000);
});
