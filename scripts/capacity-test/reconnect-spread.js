#!/usr/bin/env node
/**
 * #527 — measure how spread out client reconnects are after a server restart.
 *
 * Starts a bare socket.io server (same version as production), connects N
 * clients with the *same* reconnect options as client-v2/src/shared/js/socket-client.js,
 * stops the server for --downMs, restarts it on the same port and records when
 * each client reconnects. No app/DB involved: this measures only the client
 * backoff+jitter distribution, i.e. the shape of the herd the real server sees.
 *
 * Usage: node scripts/capacity-test/reconnect-spread.js [--clients=500] [--downMs=10000]
 *        [--delay=1000] [--delayMax=5000] [--jitter=0.5]
 */
'use strict';
const http = require('http');
const { Server } = require('socket.io');
const { io } = require('socket.io-client');

const arg = (k, d) => {
  const m = process.argv.find(a => a.startsWith(`--${k}=`));
  return m ? Number(m.split('=')[1]) : d;
};
const N = arg('clients', 500);
const DOWN_MS = arg('downMs', 10000);
const OPTS = {
  transports: ['websocket', 'polling'],
  tryAllTransports: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: arg('delay', 1000),
  reconnectionDelayMax: arg('delayMax', 5000),
  randomizationFactor: arg('jitter', 0.5),
  timeout: 12000,
};

function startServer(port) {
  return new Promise(resolve => {
    const srv = http.createServer();
    const ioSrv = new Server(srv);
    srv.listen(port, () => resolve({ srv, ioSrv, port: srv.address().port }));
  });
}
function stopServer({ srv, ioSrv }) {
  return new Promise(resolve => { ioSrv.close(); srv.close(() => resolve()); });
}
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))];

(async () => {
  let s = await startServer(0);
  const port = s.port;
  const url = `http://127.0.0.1:${port}`;
  const clients = [];
  await Promise.all(Array.from({ length: N }, () => new Promise(res => {
    const c = io(url, OPTS);
    c.once('connect', res);
    clients.push(c);
  })));
  console.log(`connected ${N} clients; stopping server for ${DOWN_MS} ms`);

  await stopServer(s);
  await new Promise(r => setTimeout(r, DOWN_MS));
  const reconnectAt = [];
  const t0 = Date.now();
  clients.forEach(c => c.io.once('reconnect', () => reconnectAt.push(Date.now() - t0)));
  s = await startServer(port);
  const tUp = Date.now() - t0;

  const deadline = Date.now() + OPTS.reconnectionDelayMax * 3 + 15000;
  while (reconnectAt.length < N && Date.now() < deadline) await new Promise(r => setTimeout(r, 100));

  const d = reconnectAt.map(t => t - tUp).sort((a, b) => a - b);
  const buckets = {};
  for (const t of d) { const b = Math.floor(t / 500) * 500; buckets[b] = (buckets[b] || 0) + 1; }
  const peak = Math.max(...Object.values(buckets));
  console.log(JSON.stringify({
    clients: N, reconnected: d.length, downMs: DOWN_MS, opts: {
      delay: OPTS.reconnectionDelay, delayMax: OPTS.reconnectionDelayMax, jitter: OPTS.randomizationFactor },
    msAfterServerUp: { min: d[0], p50: pct(d, 50), p90: pct(d, 90), p99: pct(d, 99), max: d[d.length - 1] },
    peakPer500ms: peak, peakShare: +(peak / d.length).toFixed(3),
  }, null, 1));
  console.log('histogram (500 ms buckets after server up):');
  for (const [b, n] of Object.entries(buckets)) console.log(`${String(b).padStart(6)} ms ${String(n).padStart(5)} ${'#'.repeat(Math.round(n / peak * 50))}`);

  clients.forEach(c => c.close());
  await stopServer(s);
  process.exit(0);
})();
