#!/usr/bin/env node
'use strict';
/**
 * v1 vs v2, same server, same data, same emulated phone (F580, dev only). Prints a JSON report.
 *   npm --prefix client-v2 run build
 *   node tools/v2-measure.js [--db <sqlite to copy>] [--runs 9] [--moves 20] [--port 3106]
 *
 * An HTTP/2 proxy stands in front like Cloudflare does: v1 is ~50 small files and HTTP/1.1 alone would make it lose.
 * Load: Chromium, 390×844, CPU ÷4, 150 ms RTT, 1.6 Mbit/s; v1 and v2 alternate. cold = empty cache, warm = second
 * visit. Moves: CPU ÷4, no network emulation (CDP does not throttle an open WebSocket).
 * The same in-page observers time both clients, so no number depends on either client's own code.
 */
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const http2 = require('http2');
const path = require('path');
const { boot, launch, guest, startGame, clickCell, poll, arg } = require('./v2-harness');

const RUNS = Number(arg('--runs', 9));
const MOVES = Number(arg('--moves', 20));
const PORT = Number(arg('--port', 3106));
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, ignoreHTTPSErrors: true, serviceWorkers: 'block' };
const NET = { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.ceil((p / 100) * s.length) - 1] * 10) / 10 : null; };
const stat = (xs) => ({ p50: pct(xs, 50), min: pct(xs, 1), max: pct(xs, 100), n: xs.length });

function proxy(tmp) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', `${tmp}/k.pem`, '-out', `${tmp}/c.pem`], { stdio: 'ignore' });
  const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'http2-settings']);
  const clean = (h) => Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(':') && !HOP.has(k)));
  const srv = http2.createSecureServer({ allowHTTP1: true, key: fs.readFileSync(`${tmp}/k.pem`), cert: fs.readFileSync(`${tmp}/c.pem`) }, (req, res) => {
    const up = http.request({ port: PORT, path: req.url, method: req.method, headers: { ...clean(req.headers), host: `localhost:${PORT + 1}` } }, (r) => {
      res.writeHead(r.statusCode, clean(r.headers)); r.pipe(res);
    });
    up.on('error', () => res.destroy()); req.pipe(up);
  });
  srv.on('upgrade', (req, sock, head) => {
    const up = http.request({ port: PORT, path: req.url, headers: req.headers });
    up.on('upgrade', (r, s, h) => {
      sock.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
      if (h.length) sock.write(h); if (head.length) s.write(head);
      s.setNoDelay(true); sock.setNoDelay(true);
      s.pipe(sock); sock.pipe(s); s.on('error', () => sock.destroy()); sock.on('error', () => s.destroy());
    });
    up.on('response', (r) => { sock.end(`HTTP/1.1 ${r.statusCode} x\r\n\r\n`); });
    up.on('error', () => sock.destroy()); up.end();
  });
  // Trusting this one key (not "ignore errors"): Chromium does not cache anything from a page with a certificate error.
  const pub = new crypto.X509Certificate(fs.readFileSync(`${tmp}/c.pem`)).publicKey.export({ type: 'spki', format: 'der' });
  srv.spki = crypto.createHash('sha256').update(pub).digest('base64');
  return new Promise((r) => srv.listen(PORT + 1, () => r(srv)));
}

/** In every page: when the first real row / stone is in the DOM; LCP; per-move DOM times. */
function observe() {
  window.__m = { lcp: 0, cls: 0, long: 0 };
  const seen = (name, sel) => { if (!(name in window.__m) && document.querySelector(sel)) window.__m[name] = performance.now(); };
  const STONE = '#game-canvas [data-stone], #game-canvas .gb-stone, #game-canvas .stone, #game-canvas use[href*=piece]';
  new MutationObserver(() => { seen('rows', '.ptbl tbody tr a'); if (!('board' in window.__m)) { const b = document.getElementById('game-canvas')?.__gboard; if (b && (b.moveHistory || []).length) window.__m.board = performance.now(); } seen('stone', STONE); })
    .observe(document, { subtree: true, childList: true, attributes: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.long += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
}

/** One visit → numbers. `key`: the observed moment that counts as "ready". */
async function visit(ctx, url, key) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  let bytes = 0; let reqs = 0;
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  cdp.on('Network.requestWillBeSent', () => { reqs++; });
  await cdp.send('Network.emulateNetworkConditions', NET);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction((k) => k in window.__m, key, { timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
  const m = await page.evaluate(() => window.__m);
  await page.close();
  return { ready: m[key], lcp: m.lcp, tbt: m.long, cls: m.cls, kb: bytes / 1024, reqs };
}

async function loads(browser, seed, urls, key) {
  const out = {};
  for (let i = -1; i < RUNS; i++) {
    for (const [name, url] of Object.entries(urls)) {
      const ctx = await browser.newContext({ ...PHONE, storageState: seed });
      await ctx.addInitScript(observe);
      for (const cache of ['cold', 'warm']) {
        const r = await visit(ctx, url, key);
        if (i < 0) continue; // first pair warms the server
        const o = (out[`${name} ${cache}`] ??= {});
        for (const [k, v] of Object.entries(r)) (o[k] ??= []).push(v);
      }
      await ctx.close();
    }
  }
  for (const o of Object.values(out)) for (const k of Object.keys(o)) o[k] = stat(o[k]);
  return out;
}

/** Click → own stone in the DOM, click → server ack (broadcast applied), click → stone at the opponent. */
async function moves(srv, pages, userId) {
  const out = { own: [], confirmed: [], opponent: [] };
  const game = () => srv.game(userId);
  for (const { page, ctx } of pages) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (let i = 0; i < MOVES; i++) {
    const n = game().moveCount;
    const mover = pages.find((p) => p.user.userId === game().currentTurn).page;
    const other = pages.find((p) => p.page !== mover).page;
    const arm = (p) => p.evaluate((want) => {
      const b = document.getElementById('game-canvas').__gboard; const t = (window.__t = {});
      addEventListener('pointerdown', () => { t.down = performance.timeOrigin + performance.now(); }, { once: true, capture: true });
      const look = () => {
        const now = performance.timeOrigin + performance.now();
        if (!t.own && b.optimisticStone) t.own = now;
        if (!t.count && b.moveHistory.length === want) t.count = now;
      };
      const mo = new MutationObserver(look); mo.observe(b.svg || document.getElementById('game-canvas'), { subtree: true, childList: true, attributes: true });
      t.stop = () => mo.disconnect();
    }, n + 1);
    await arm(mover); await arm(other);
    await clickCell(mover, 1 + (i % 2) * 2 + 4 * Math.floor((i % 8) / 2), 1 + 2 * Math.floor(i / 8)); // never five in a row
    if (!(await poll(() => game().moveCount, n + 1))) { if (arg('--shot', null)) { await mover.screenshot({ path: arg('--shot') }); } } if (game().moveCount !== n + 1) throw new Error(`move ${i} not played`);
    await other.waitForFunction(() => window.__t.count); await mover.waitForFunction(() => window.__t.count);
    const a = await mover.evaluate(() => { window.__t.stop(); return window.__t; }); const b = await other.evaluate(() => { window.__t.stop(); return window.__t; });
    if (a.own) out.own.push(a.own - a.down);
    out.confirmed.push(a.count - a.down); out.opponent.push(b.count - a.down);
  }
  for (const k of Object.keys(out)) out[k] = { p50: pct(out[k], 50), p95: pct(out[k], 95), n: out[k].length };
  return out;
}

(async () => {
  const origin = `https://localhost:${PORT + 1}`;
  const srv = await boot({ port: PORT, db: arg('--db', null), origin });
  const px = await proxy(srv.tmp);
  const browser = await launch('chromium', { args: [`--ignore-certificate-errors-spki-list=${px.spki}`] });
  const report = { emulation: { NET, cpu: 4, viewport: '390x844' }, runs: RUNS };
  const watch = (p) => p.on('dialog', (d) => d.accept());
  try {
    const A = await guest(browser, origin, watch, 'A', PHONE); const B = await guest(browser, origin, watch, 'B', PHONE);
    report.protocol = await A.page.evaluate(() => performance.getEntriesByType('navigation')[0].nextHopProtocol);
    report.rankings = await loads(browser, await A.ctx.storageState(), { v1: `${origin}/rankings.html`, v2: `${origin}/v2/rankings` }, 'rows');

    const { roomPath } = await startGame(A.page, B.page, origin);
    const v1Room = `${origin}/room.html${roomPath.slice(roomPath.indexOf('?'))}`;
    report.moves = { v2: await moves(srv, [A, B], A.user.userId) };
    // A spectator opens the running game: the room page with stones on the board, nobody's game is disturbed.
    const S = await guest(browser, origin, watch, 'S', PHONE);
    const seed = await S.ctx.storageState(); await S.ctx.close();
    report.room = await loads(browser, seed, { v1: v1Room, v2: origin + roomPath }, 'board');
    await B.page.click('[data-testid=act-resign]'); await B.page.click('[data-testid=act-resign]'); await A.page.waitForSelector('[data-testid=result]'); // resign = two taps (#216)
    await startAgain(A.page, B.page);
    await A.page.goto(v1Room); await B.page.goto(v1Room);
    await poll(() => srv.game(A.user.userId).status, 'ongoing', 15000);
    await A.page.waitForTimeout(6000); // v1's reconnect toast lies over the board for a few seconds
    report.moves.v1 = await moves(srv, [A, B], A.user.userId);

    // v2 only: rankings → home → rankings without a document load.
    const t = await (await browser.newContext({ ...PHONE, storageState: seed })).newPage();
    const cdp = await t.context().newCDPSession(t);
    await t.goto(`${origin}/v2/rankings`); await t.waitForSelector('.ptbl tbody tr');
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', NET); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const spa = [];
    for (let i = 0; i < RUNS; i++) {
      await t.click('a.pnav__brand'); await t.waitForSelector('[data-testid=rooms-section]');
      spa.push(await t.evaluate(() => new Promise((r) => {
        const at = performance.now();
        new MutationObserver((_, o) => { if (document.querySelector('.ptbl tbody tr a')) { o.disconnect(); r(performance.now() - at); } }).observe(document.body, { subtree: true, childList: true });
        document.querySelector('a[href$="/v2/rankings"]').click();
      })));
    }
    report.spaNavigationToRankings = stat(spa);
  } finally {
    console.log(JSON.stringify(report, null, 1));
    await browser.close(); px.close(); srv.stop();
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

async function startAgain(a, b) {
  await a.click('[data-testid=ready]'); await b.click('[data-testid=ready]');
  for (const p of [a, b]) await p.waitForSelector('.v2-room[data-status=ongoing]');
}
