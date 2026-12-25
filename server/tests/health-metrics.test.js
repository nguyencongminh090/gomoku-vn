'use strict';

/**
 * health-metrics.test.js — #526: /healthz, /readyz, loopback metrics listener, RED counters.
 */

const express = require('express');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { once } = require('events');
const { createHealthRouter, metricsHandler, startMetricsServer } = require('../routes/health');
const { createMetrics, percentile } = require('../utils/metrics');

function appWith(db) {
  const app = express();
  app.use(createHealthRouter({ db }));
  app.get('*', (req, res) => res.send('<html>login</html>')); // the real SPA catch-all shape
  return app;
}
/** Minimal supertest stand-in: listen on an ephemeral loopback port, fetch, close. */
async function call(target, method, urlPath) {
  let srv = null;
  let base = target;
  if (typeof target !== 'string') {
    srv = http.createServer(target);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${srv.address().port}`;
  }
  try {
    const res = await fetch(base + urlPath, { method });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, headers: Object.fromEntries(res.headers), body };
  } finally { if (srv) srv.close(); }
}
const request = (target) => ({ get: (u) => call(target, 'GET', u), post: (u) => call(target, 'POST', u) });
const okDb = { prepare: () => ({ get: () => ({ 1: 1 }) }) };
const deadDb = { prepare: () => { throw new Error('SQLITE_CANTOPEN'); } };

describe('/healthz and /readyz', () => {
  test('/healthz → 200 JSON {status:ok}, no-store, no data', async () => {
    const r = await request(appWith(okDb)).get('/healthz');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/json/);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({ status: 'ok' });
  });

  test('/readyz → 200 when the DB answers', async () => {
    const r = await request(appWith(okDb)).get('/readyz');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: 'ok' });
  });

  test('/readyz → 503 when the DB throws, error text not leaked', async () => {
    const r = await request(appWith(deadDb)).get('/readyz');
    expect(r.status).toBe(503);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({ status: 'unavailable', check: 'db' });
    expect(JSON.stringify(r.body)).not.toMatch(/SQLITE/);
  });

  test('/healthz still answers when the DB is down (liveness ≠ readiness)', async () => {
    expect((await request(appWith(deadDb)).get('/healthz')).status).toBe(200);
  });
});

describe('index.js wiring', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  test('health router mounts before accessLog, static and the SPA catch-all', () => {
    const at = src.indexOf('app.use(createHealthRouter(');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(src.indexOf('app.use(accessLog)'));
    expect(at).toBeLessThan(src.indexOf('app.use(express.static(publicPath'));
    expect(at).toBeLessThan(src.indexOf("app.get('*'"));
  });
  test('metrics are not mounted on the public app', () => {
    expect(src).not.toMatch(/app\.(use|get)\(['"]\/metrics/);
  });
});

describe('metrics listener', () => {
  test('binds 127.0.0.1 only and serves the snapshot; other paths 404', async () => {
    const m = createMetrics({ loopDelay: false });
    m.recordMove(3);
    const srv = startMetricsServer({ port: 0, metrics: m });
    expect(srv).toBeNull(); // port 0 = off

    const s = http.createServer(metricsHandler({ metrics: m, liveStats: () => ({ sockets: 4 }) }));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${s.address().port}`;
    try {
      const r = await request(base).get('/metrics');
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ sockets: 4, movesAccepted: 1, moveMs: { n: 1, p50: 3, p99: 3 } });
      expect((await request(base).get('/healthz')).status).toBe(404);
      expect((await request(base).post('/metrics')).status).toBe(404);
    } finally { s.close(); }
  });

  // #722: a fixed port can be taken on a CI runner, so the bind goes to an OS-picked one.
  test('startMetricsServer listens on loopback, even when the configured port is taken', async () => {
    const taken = http.createServer();
    await new Promise((r) => taken.listen(0, '127.0.0.1', r));
    const { port } = taken.address();
    const realListen = http.Server.prototype.listen;
    const listen = jest.spyOn(http.Server.prototype, 'listen')
      .mockImplementation(function (_port, ...args) { return realListen.call(this, 0, ...args); });
    let srv;
    try {
      srv = startMetricsServer({ port, metrics: createMetrics({ loopDelay: false }) });
      expect(listen).toHaveBeenCalledWith(port, '127.0.0.1', expect.any(Function));
      await once(srv, 'listening'); // rejects on 'error' instead of timing out
      expect(srv.address().address).toBe('127.0.0.1');
    } finally {
      listen.mockRestore();
      if (srv) srv.close();
      taken.close();
    }
  });
});

describe('createMetrics', () => {
  test('percentile: empty → null, single sample, nearest rank', () => {
    expect(percentile([], 99)).toBeNull();
    expect(percentile([5], 50)).toBe(5);
    const a = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(a, 50)).toBe(50);
    expect(percentile(a, 99)).toBe(99);
    expect(percentile(a, 100)).toBe(100);
  });

  test('empty window → null latency and slo.ok null (not 0 / NaN)', () => {
    const s = createMetrics({ loopDelay: false }).snapshot();
    expect(s.moveMs).toEqual({ n: 0, p50: null, p99: null, max: null });
    expect(s.slo).toEqual({ targetMs: 20, moveDelayP99Ms: null, ok: null });
    expect(s.eventLoopMs).toBeNull();
    expect(s.sockets).toBeNull();
  });

  test('ring wraps: only the last `window` samples count, counter keeps the total', () => {
    const m = createMetrics({ window: 4, loopDelay: false });
    [100, 100, 1, 2, 3, 4].forEach((v) => m.recordMove(v));
    const s = m.snapshot();
    expect(s.movesAccepted).toBe(6);
    expect(s.moveMs).toMatchObject({ n: 4, max: 4, p50: 2 });
  });

  test('bad samples count the move but stay out of the window', () => {
    const m = createMetrics({ loopDelay: false });
    m.recordMove(NaN); m.recordMove(-1);
    expect(m.snapshot()).toMatchObject({ movesAccepted: 2, moveMs: { n: 0 } });
  });

  test('SLO flag flips when p99 exceeds the target', () => {
    const m = createMetrics({ loopDelay: false });
    for (let i = 0; i < 99; i++) m.recordMove(1);
    m.recordMove(1);
    expect(m.snapshot().slo.ok).toBe(true);
    for (let i = 0; i < 5; i++) m.recordMove(500);
    expect(m.snapshot().slo.ok).toBe(false);
  });

  test('movesPerMin reports the last full minute; uptime from start', () => {
    let t = 10 * 60000 + 5000;
    const m = createMetrics({ now: () => t, loopDelay: false });
    m.recordMove(1); m.recordMove(1); m.recordMove(1);
    expect(m.snapshot().movesPerMin).toBe(0); // current minute still filling
    t += 60000;
    expect(m.snapshot()).toMatchObject({ movesPerMin: 3, uptimeS: 60 });
    t += 120000;
    expect(m.snapshot().movesPerMin).toBe(0); // stale bucket not reported
  });

  test('a blocked event loop shows in eventLoopMs and breaks the SLO while handler time stays tiny', async () => {
    const m = createMetrics();
    try {
      m.recordMove(0.2);
      m.snapshot(); // reset the loop window
      await new Promise((r) => setTimeout(r, 50));
      const t0 = Date.now(); while (Date.now() - t0 < 60) { /* block the loop like a sync DB write */ }
      await new Promise((r) => setTimeout(r, 50));
      const s = m.snapshot();
      expect(s.moveMs.p99).toBe(0.2);
      expect(s.eventLoopMs.max).toBeGreaterThanOrEqual(40);
      expect(s.slo.ok).toBe(false);
      expect(s.slo.moveDelayP99Ms).toBeGreaterThan(20);
    } finally { m.close(); }
  });

  test('error counters', () => {
    const m = createMetrics({ loopDelay: false });
    m.socketHandlerError(); m.http5xx(); m.http5xx(); m.uncaught(); m.moveRejected();
    expect(m.snapshot()).toMatchObject({ socketHandlerErrors: 1, http5xx: 2, uncaught: 1, movesRejected: 1 });
  });
});

describe('errorHandler feeds http5xx', () => {
  test('an unexpected route error bumps http5xx; an AppError 4xx does not', async () => {
    jest.spyOn(require('../utils/logger'), 'error').mockImplementation(() => {});
    const { metrics } = require('../utils/metrics');
    const { errorHandler, AppError } = require('../middleware/errorHandler');
    const app = express();
    app.get('/boom', () => { throw new Error('x'); });
    app.get('/bad', () => { throw new AppError(400, 'bad'); });
    app.use(errorHandler);
    const before = metrics.snapshot().http5xx;
    expect((await request(app).get('/boom')).status).toBe(500);
    expect((await request(app).get('/bad')).status).toBe(400);
    expect(metrics.snapshot().http5xx - before).toBe(1);
  });
});
