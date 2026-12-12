#!/usr/bin/env node
/* Real-app UI shots + measurements for the home page (#628). Starts server/index.js on a spare port with a throwaway
 * DB, seeds live games, runs a viewport/state matrix, writes PNGs + report.json, stops the server by PID, deletes the DB.
 * Usage: node scripts/shoot-home.js [--out DIR] [--live N] [--port P] [--only in|out] [--quick]
 * Never touches server/db/gomoku.db. See e2e/README.md "Shoot script". */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const { chromium } = require(ROOT + '/node_modules/playwright');
const { io } = require(ROOT + '/node_modules/socket.io-client');
const { measure } = require('./lib/measure-page');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const PORT = Number(arg('port', 3123));
const LIVE = Number(arg('live', 3));
const ONLY = arg('only', null);
const QUICK = !!arg('quick', false);
const OUT = path.resolve(arg('out', path.join(os.tmpdir(), 'shoot-home')));
const B = `http://localhost:${PORT}`;
const STORE = process.env.PLAYWRIGHT_BROWSERS_PATH || '/run/media/ngmint/Data/Application/playwright/ms-playwright';
const EXE = process.env.PW_CHROMIUM_PATH || (() => { // newest installed full Chromium, never the package default
  const d = fs.readdirSync(STORE).filter((n) => /^chromium-\d+$/.test(n)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1])[0];
  return path.join(STORE, d, 'chrome-linux64/chrome');
})();
const H = { 1280: 800, 1440: 900, 1920: 1080, 1366: 650, 1536: 730 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NAMES = [['Tuấn Caro', 'Linh_99'], ['Mai Anh', 'kaito'], ['Bảo Ngọc', 'HoàngLong'], ['Quốc Việt', 'Thu Hà'], ['An Nhiên', 'Đức Anh']];
const MOVES = [[7, 7], [8, 8], [6, 6], [5, 5], [8, 6], [6, 8], [7, 6], [9, 6], [5, 6], [4, 6], [7, 5], [7, 8]];

async function register(ctxOrNull, u, name) {
  const r = await fetch(B + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify({ username: u, password: 'Passw0rd!x', displayName: name }) });
  if (!r.ok) throw new Error('register ' + r.status + ' ' + (await r.text()));
  const cookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  return { cookie, user: (await r.json()).user };
}
const conn = (cookie) => new Promise((res, rej) => { const s = io(B, { transports: ['websocket'], extraHeaders: { cookie, origin: B } }); s.on('connect', () => res(s)); s.on('connect_error', rej); });
const once = (s, ev) => new Promise((r) => s.once(ev, r));
const sockets = [];
let tagN = 0;

async function seedBatch(n) {
  const tag = Date.now().toString(36).slice(-5) + tagN++;
  for (let i = 0; i < n; i++) {
    const [na, nb] = NAMES[i % NAMES.length];
    const a = await conn((await register(null, `sa${tag}${i}`, na)).cookie);
    const b = await conn((await register(null, `sb${tag}${i}`, nb)).cookie);
    sockets.push(a, b);
    const joined = once(a, 'room:joined');
    a.emit('room:create', { roomName: `Seed ${i}`, boardSize: 15, winningRule: 'freestyle', ranked: false, playerScope: 'all', ruleWall: false, rulePortal: false, ruleSwap2: false, openingRule: null, timerMode: 'per_game', timerSeconds: 3600, timerIncrementSeconds: 0 });
    const room = await joined;
    const bj = once(b, 'room:joined');
    b.emit('room:join', { roomId: room.roomId });
    await bj;
    a.emit('room:sit', { slot: 1 }); await sleep(200);
    b.emit('room:sit', { slot: 2 }); await sleep(200);
    const init = once(a, 'game:init');
    a.emit('room:ready'); b.emit('room:ready');
    await Promise.race([init, sleep(3000)]);
    const mv = MOVES.slice(0, Math.max(3, 12 - i * 3));
    for (let k = 0; k < mv.length; k++) {
      const [x, y] = mv[k];
      await new Promise((r) => { (k % 2 ? b : a).emit('game:move', { x, y }, r); setTimeout(r, 2000); });
    }
  }
}
const liveCount = async () => ((await (await fetch(B + '/api/home')).json()).live || []).length;
/* Seeded sockets send no room:presence, so the server ends their games after ~2 min (cause not confirmed). Re-seed in
 * batches ≥45 s apart (grace-room cap per IP) before every run that needs live games. */
let lastSeed = 0;
async function ensureLive(n) {
  if (n <= 0 || (await liveCount()) >= n) return;
  const wait = lastSeed + 45000 - Date.now();
  if (wait > 0) await sleep(wait);
  sockets.splice(0).forEach((s) => s.close());
  await seedBatch(n);
  lastSeed = Date.now();
}

function startServer(dbDir) {
  const env = { ...process.env, PORT: String(PORT), GOMOKU_DB_PATH: path.join(dbDir, 'shoot.db'), JWT_SECRET: 'shoot-home-throwaway', // secret-scan:allow throwaway CORS_ORIGIN: B, AUTH_LIMITER_MAX: '5000', PLAIN_HTTP_TEST: '1', V2_ROOT: 'true' };
  const p = spawn('node', ['server/index.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('exit', (c) => { if (c) console.error('server exited', c, log.slice(-600)); });
  return p;
}
async function waitUp() { for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/home')).ok) return; } catch {} await sleep(500); } throw new Error('server did not start'); }

function matrix() {
  const runs = [];
  for (const state of ['in', 'out']) {
    for (const w of QUICK ? [1440] : [1280, 1366, 1440, 1536, 1920]) runs.push({ state, mode: 'light', w });
    runs.push({ state, mode: 'dark', w: 1440 });
    if (QUICK) continue;
    runs.push({ state, mode: 'light', w: 1440, lang: 'en', tag: 'en' });
    runs.push({ state, mode: 'light', w: 1440, reduced: true, tag: 'rm' });
    runs.push({ state, mode: 'light', w: 1440, scrollMid: true, tag: 'morph' });
    runs.push({ state, mode: 'light', w: 1440, scroll: '.c2-s2', tag: 's2' });
    runs.push({ state, mode: 'dark', w: 1440, scroll: '.c2-s3', tag: 's3' });
  }
  const live0 = runs.filter((r) => ['1366', '1440'].includes(String(r.w)) && !r.tag).map((r) => ({ ...r, live0: true }));
  return [...runs, ...(QUICK ? [] : live0)].filter((r) => !ONLY || r.state === ONLY);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shoot-home-db-'));
  const srv = startServer(dbDir);
  const cleanup = () => { try { process.kill(srv.pid); } catch {} fs.rmSync(dbDir, { recursive: true, force: true }); };
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  let browser;
  try {
    await waitUp();
    browser = await chromium.launch({ executablePath: EXE });
    const report = [];
    let n = 0;
    // live-seeded runs first (live N), then live-0 runs once the seeded games are closed by the server
    const runs = matrix().sort((a, b) => !!a.live0 - !!b.live0);
    for (const r of runs) {
      if (r.live0) { if (sockets.length) { sockets.splice(0).forEach((s) => s.close()); await sleep(3000); } }
      else await ensureLive(LIVE);
      const ctx = await browser.newContext({ viewport: { width: r.w, height: H[r.w] }, reducedMotion: r.reduced ? 'reduce' : 'no-preference', locale: r.lang === 'en' ? 'en-US' : 'vi-VN' });
      if (r.state === 'in') {
        // register through the context so its cookie jar gets the session; gvn_user alone makes requireAuth redirect
        const res = await ctx.request.post(B + '/api/auth/register', { data: { username: 'shot' + Date.now().toString(36) + n++, password: 'Passw0rd!x', displayName: 'Minh' }, headers: { origin: B } });
        const { user } = await res.json();
        await ctx.addInitScript((uid) => localStorage.setItem('gvn_user', JSON.stringify({ userId: uid, displayName: 'Minh', isGuest: false })), user.userId);
      }
      // a first visit defaults to dark: always set the mode explicitly
      await ctx.addInitScript(([m, l]) => { localStorage.setItem('gvn_color_mode', m); localStorage.setItem('play3cr_lang', l); }, [r.mode, r.lang || 'vi']);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 160)); });
      page.on('requestfailed', (q) => { if (!/socket\.io/.test(q.url())) errors.push('failed: ' + q.url()); });
      page.on('response', (s) => { if (s.status() >= 400) errors.push(s.status() + ' ' + s.url()); });
      await page.goto(B + (r.lang === 'en' ? '/en/' : '/'), { waitUntil: 'load' });
      await page.waitForSelector('.c2-root, #screen-home', { timeout: 15000 }).catch(() => errors.push('home root not found'));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(r.reduced ? 400 : 1500);
      if (r.scroll) { await page.evaluate((sel) => { const e = document.querySelector(sel); scrollTo(0, e.getBoundingClientRect().top + scrollY - 56); }, r.scroll); await page.waitForTimeout(2800); }
      if (r.scrollMid) { await page.evaluate(() => { const s2 = document.querySelector('.c2-s2'); scrollTo(0, (s2.getBoundingClientRect().top + scrollY - 56) / 2); }); await page.waitForTimeout(500); }
      const m = await page.evaluate(measure);
      const extra = await page.evaluate(() => ({ cards: document.querySelectorAll('.c2-g').length, board: !!document.querySelector('.c2-face svg'), scroller: document.scrollingElement.scrollHeight }));
      const name = `${r.live0 ? 'live0-' : ''}${r.state}-${r.mode}-${r.w}${r.tag ? '-' + r.tag : ''}`;
      await page.screenshot({ path: path.join(OUT, name + '.png') });
      report.push({ name, ...m, ...extra, errors });
      console.log(name, JSON.stringify({ hs: m.hscroll, h1: m.h1, lines: m.h1Lines, fit: m.fit && m.fit.ok, min: m.minContrast, fails: m.contrastFails.map((f) => f.text + ':' + f.ratio), cards: extra.cards, run: m.running, err: errors.length }));
      await ctx.close();
    }
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
    console.log(`\n${report.length} runs → ${OUT}/report.json; console errors in ${report.filter((x) => x.errors.length).length} runs`);
  } finally {
    sockets.forEach((s) => s.close());
    if (browser) await browser.close();
    cleanup();
  }
})().catch((e) => { console.error(e); process.exit(1); });
