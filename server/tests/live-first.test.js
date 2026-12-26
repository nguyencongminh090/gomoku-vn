'use strict';

/**
 * live-first.test.js — #730: page reads take turns on the event loop so that live moves go first and one client cannot
 * hold up the others, and are refused once the line shows that the server is not keeping up.
 */

const express = require('express');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { liveFirst, SLICE_MS, BURST_MS, STANDING_MS, MAX_WAITING_PER_CLIENT } = require('../middleware/live-first');

/** The middleware plus a log of what ran and in which turn of the event loop. `cost` = how long one read takes. */
function setup() {
  const onRefuse = jest.fn();
  const clock = { ms: 0, cost: 0 };
  const mw = liveFirst({ onRefuse, now: () => clock.ms });
  const ran = [];
  let turn = 0;
  let on = true;
  (function count() { setImmediate(() => { turn += 1; if (on) count(); }); })();
  const ask = (name, { method = 'GET', path = '/rankings', ip = '203.0.113.1' } = {}) => {
    const res = {
      destroyed: false, headers: {}, body: null, code: 200, kind: null,
      status(c) { this.code = c; return this; }, set(h) { Object.assign(this.headers, h); return this; },
      type(k) { this.kind = k; return this; }, json(b) { this.body = b; }, send(b) { this.body = b; },
    };
    const req = { method, path, headers: { 'cf-connecting-ip': ip }, socket: { remoteAddress: '127.0.0.1' } };
    mw(req, res, () => { ran.push([name, turn]); clock.ms += clock.cost; });
    return res;
  };
  return { ask, ran, clock, onRefuse, names: () => ran.map((r) => r[0]), stop: () => { on = false; } };
}
const turns = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

let t;
beforeEach(() => { t = setup(); });
afterEach(() => { t.stop(); jest.restoreAllMocks(); });

test('idle server: a read runs at once', async () => {
  t.ask('a');
  expect(t.names()).toEqual(['a']);
  await turns(3);
  t.ask('b');
  expect(t.names()).toEqual(['a', 'b']);
});

test.each([
  ['a read longer than the slice has the turn to itself', SLICE_MS * 2, [1, 1, 1, 1, 1, 1, 1, 1, 1]],
  ['short reads share a turn until the slice is used up', SLICE_MS / 4, [1, 4, 4]],
])('reads that arrive together run in order: %s', async (_n, cost, perTurn) => {
  t.clock.cost = cost;
  const names = [...'abcdefghi'];
  for (const n of names) t.ask(n);
  expect(t.names()).toEqual(['a']);
  await turns(12);
  expect(t.names()).toEqual(names);
  const count = {};
  for (const [, turn] of t.ran) count[turn] = (count[turn] || 0) + 1;
  expect(Object.values(count)).toEqual(perTurn);
});

test.each([
  ['a write', { method: 'POST', path: '/api/puzzles/1/solve' }],
  ['a socket ticket', { method: 'POST', path: '/api/socket-ticket' }],
  ['a sign-in', { method: 'GET', path: '/api/auth/google/callback' }],
])('%s does not wait in the line', (_n, req) => {
  t.ask('a');
  t.ask('b');
  t.ask('now', req);
  expect(t.names()).toEqual(['a', 'now']);
});

test('a visitor who left while waiting costs nothing', async () => {
  t.ask('a');
  const gone = [t.ask('b'), t.ask('c')];
  t.ask('d');
  for (const res of gone) res.destroyed = true;
  await turns(2);
  expect(t.names()).toEqual(['a', 'd']);
});

test('clients take turns: many reads from one do not hold up another', async () => {
  for (const n of ['a1', 'a2', 'a3', 'a4', 'a5']) t.ask(n);
  t.ask('b1', { ip: '203.0.113.2' });
  t.ask('b2', { ip: '203.0.113.2' });
  t.ask('c1', { ip: '2001:db8:1:2::5' });
  t.ask('c2', { ip: '2001:db8:1:2::6' }); // one IPv6 network is one client
  await turns(12);
  expect(t.names()).toEqual(['a1', 'a2', 'b1', 'c1', 'a3', 'b2', 'c2', 'a4', 'a5']);
});

describe('more reads than the server can clear', () => {
  const COST = 40;
  let n = 0;
  /** `count` reads from as many visitors, at the same moment; how many were let in. */
  const crowd = (count) => Array.from({ length: count }, () => t.ask('x', { ip: `10.0.${n >> 8}.${n++ & 255}` })).filter((r) => r.code === 200).length;
  const cleared = async () => { for (let last = -1; t.ran.length !== last;) { last = t.ran.length; await turns(2); } };
  beforeEach(async () => { // the server has learned what a read costs
    t.clock.cost = COST;
    crowd(40);
    await cleared();
  });

  test('a burst is let in as long as it can be cleared in BURST_MS', () => {
    const inside = crowd(200);
    expect(inside * COST).toBeGreaterThan(BURST_MS * 0.9);
    expect(inside * COST).toBeLessThan(BURST_MS * 1.1);
    expect(t.onRefuse).toHaveBeenCalledTimes(200 - inside);
  });

  test('a line that never empties is kept at STANDING_MS, and a new burst is fine once it has cleared', async () => {
    crowd(60);
    for (let ms = 0; ms <= BURST_MS; ms += COST) { crowd(1); await turns(1); } // as many come as are served
    expect(t.onRefuse).not.toHaveBeenCalled(); // up to here it could have been a burst
    expect(crowd(1)).toBe(0); // 60 waiting, 2.4 s: too long for a standing line
    expect(t.ask('data', { path: '/api/home', ip: '198.51.100.1' }).code).toBe(200); // the data of a page that is already open
    await turns(60 - STANDING_MS / COST + 3);
    expect(crowd(1)).toBe(1);
    await cleared();
    expect(crowd(60)).toBe(60);
  });

  test('a client that filled its own line is refused, the others are not', async () => {
    const mine = Array.from({ length: 200 }, () => t.ask('greedy')).filter((r) => r.code === 200).length;
    expect(mine * COST).toBeLessThan(BURST_MS * 1.1);
    t.ran.length = 0;
    expect(t.ask('other', { ip: '203.0.113.2' }).code).toBe(200);
    await turns(4);
    expect(t.names().slice(0, 3)).toContain('other');
  });

  test('one long stall does not make every read look slow', async () => {
    t.clock.cost = 5000;
    t.ask('stall');
    t.clock.cost = COST;
    expect(crowd(50)).toBe(50);
    await turns(3);
    expect(crowd(10)).toBe(10);
  });

  test('503 says when to come back: JSON for the API, a page that reloads itself for a visitor', () => {
    crowd(200);
    const api = t.ask('api', { path: '/api/home', ip: '198.51.100.1' });
    expect(api.code).toBe(503);
    expect(api.headers).toMatchObject({ 'Retry-After': '3', 'Cache-Control': 'no-store' });
    expect(api.body).toEqual({ error: expect.any(String), code: 'SERVER_BUSY' });
    const page = t.ask('page', { path: '/u/someone', ip: '198.51.100.1' });
    expect(page).toMatchObject({ code: 503, kind: 'html' });
    expect(page.body).toContain('http-equiv="refresh" content="3"');
  });

  test('the files of a page that was let in wait, but are never refused', async () => {
    crowd(200);
    expect(t.ask('page', { ip: '198.51.100.1' }).code).toBe(503);
    expect(t.ask('script', { path: '/assets/index-COAeloZh.js', ip: '198.51.100.1' }).code).toBe(200);
    expect(t.names()).not.toContain('script');
    await cleared();
    expect(t.names()).toContain('script');
  });

  // #733: "it ends in .something" used to be enough to never be refused.
  test.each([
    '/api/home/x.y', '/API/x.y', '/api/profile/avatar/7.webp', '/anything.x', '/u/a.b', '/og/u/x.png', '/sitemap.xml',
    '/history.html', '/jsx/a.js', '/js/a', '/u/x/js/a.js',
  ])('a file-looking URL is refused like any other: %s', (p) => {
    crowd(200);
    expect(t.ask('x', { path: p, ip: '198.51.100.1' }).code).toBe(503);
  });

  test.each([
    '/v2/assets/index-COAeloZh.js', '/assets/brand/favicon.svg', '/js/skin-preload.js', '/js/engine/engine.worker.js',
    '/css/diag.css', '/shared/js/i18n.js', '/vendor/fonts/nunito/style.css', '/engine/p5/b1/rapfi.wasm',
    '/manifest.webmanifest', '/sw.js', '/robots.txt', '/offline.html', '/oauth-complete.html', '/diagnostic.html',
  ])('a static file is never refused for being late: %s', (p) => {
    crowd(200);
    expect(t.ask('x', { path: p, ip: '198.51.100.1' }).code).toBe(200);
  });

  // A new file or folder under public/ or standalone/ must not become refusable by accident.
  test('every file the two static roots serve is exempt', () => {
    crowd(200);
    const urls = ['public', 'standalone'].flatMap((root) => fs.readdirSync(path.join(__dirname, '..', '..', root), { withFileTypes: true })
      .filter((e) => e.name !== 'tests')
      .map((e) => (e.isDirectory() ? `/${e.name}/x.js` : `/${e.name}`)));
    expect(urls.length).toBeGreaterThan(5);
    expect(urls.filter((p) => t.ask('x', { path: p, ip: '198.51.100.1' }).code !== 200)).toEqual([]);
  });

  test('one client cannot make the line endless, not even with static files; others are not affected', () => {
    t.ask('first', { ip: '198.51.100.1' }); // takes the free turn, so every read below has to wait
    const codes = Array.from({ length: MAX_WAITING_PER_CLIENT + 20 }, () => t.ask('flood', { path: '/js/x.js' }).code);
    expect(codes.filter((c) => c === 200)).toHaveLength(MAX_WAITING_PER_CLIENT);
    expect(codes.filter((c) => c === 503)).toHaveLength(20);
    expect(t.onRefuse).toHaveBeenCalledTimes(20);
    expect(t.ask('other', { path: '/js/x.js', ip: '203.0.113.2' }).code).toBe(200);
  });

  test('writes still go in while reads are refused', () => {
    crowd(200);
    t.ran.length = 0;
    t.ask('write', { method: 'POST', path: '/api/dm/x' });
    expect(t.names()).toEqual(['write']);
  });
});

// The reason it exists, on a real server: a message on another connection does not wait for every read.
test('real server: a socket packet overtakes the reads that arrived before it, a visitor who left is not served', async () => {
  const READS = 12;
  const block = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
  const run = async (gate) => {
    const app = express();
    if (gate) app.use(gate);
    let done = 0;
    let leaver = null;
    app.get('/', (_q, res) => { block(8); done += 1; res.end('ok'); if (leaver) leaver.destroy(); leaver = null; });
    const web = http.createServer(app);
    let before = null;
    const live = net.createServer((c) => { c.on('error', () => {}); c.on('data', () => { before = done; }); });
    const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
    const [webPort, livePort] = [await listen(web), await listen(live)];
    const dial = (port) => new Promise((r) => { const c = net.connect(port, '127.0.0.1', () => r(c)); c.on('error', () => {}); });
    const visitors = await Promise.all(Array.from({ length: READS }, () => dial(webPort)));
    const player = await dial(livePort);
    await turns(20);
    for (const v of visitors) { v.resume(); v.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n'); }
    player.write('move');
    if (gate) leaver = visitors[READS - 1]; // closes its tab as soon as the first one is served
    while (done < READS - (gate ? 1 : 0) || before === null) await turns(1);
    await turns(50);
    for (const c of [...visitors, player]) c.destroy();
    web.close();
    live.close();
    return { before, done };
  };
  expect(await run(null)).toEqual({ before: READS, done: READS }); // every read ran first
  const gated = await run(liveFirst());
  expect(gated.before).toBeLessThanOrEqual(3);
  expect(gated.done).toBe(READS - 1);
});

test('the server mounts it behind the health probes, which never wait, and in front of every page and API route', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const order = ['app.use(createHealthRouter(', 'app.use(liveFirst(', 'app.use(seoRouter(', "app.use('/v2',", 'app.use(v2Root.router)', "app.use('/api/games',"];
  const at = order.map((s) => src.indexOf(s));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
});
