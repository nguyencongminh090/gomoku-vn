'use strict';
/** Shared by v2-browser-check.js and v2-measure.js (F580): the real server on a temp DB, installed browsers, two players. */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

/** `db`: a database to copy into the temp folder; `origin`: the public URL when a proxy stands in front. */
async function boot({ port, leases = false, db = null, origin = null, relaxEngineLimit = true }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-check-'));
  const url = origin || `http://localhost:${port}`;
  if (db) fs.copyFileSync(db, path.join(tmp, 'check.db'));
  Object.assign(process.env, {
    PORT: String(port), GOMOKU_DB_PATH: path.join(tmp, 'check.db'),
    ENGINE_LEASES_ENABLED: leases ? 'true' : 'false', ENGINE_ISOLATED_PAGES: '', CORS_ORIGIN: url, METRICS_PORT: '0',
    MAX_ROOMS_PER_IP: '50', JWT_SECRET: crypto.randomBytes(32).toString('base64url'), LOG_LEVEL: process.env.LOG_LEVEL || 'error',
  });
  // WebKit applies upgrade-insecure-requests to http://localhost too and then loads nothing. Test process only.
  require('../server/config/csp').cspDirectives.upgradeInsecureRequests = null;
  const { server, io } = require('../server/index.js');
  const EngineHandler = require('../server/socket/handlers/EngineHandler');
  if (relaxEngineLimit) EngineHandler.ENGINE_RATE.request.limit = 1000; // 6 per minute per user; one run asks more often
  const roomManager = require('../server/managers/RoomManager');
  if (!server.listening) await new Promise((r) => server.once('listening', r));
  return {
    url, io, tmp,
    leases: () => EngineHandler.getLeaseManager().list(),
    sockets: (userId) => [...io.of('/').sockets.values()].filter((s) => s.user.userId === userId).length,
    game: (userId) => roomManager.getRoomByUser(userId).gameState,
    stop: () => { io.disconnectSockets(true); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); },
  };
}

/** Newest installed revision; never `playwright install` (skill playwright-e2e-safety). */
async function launch(kind, opts = {}) {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || '/run/media/ngmint/Data/Application/playwright/ms-playwright';
  const bin = { chromium: 'chrome-linux64/chrome', firefox: 'firefox/firefox', webkit: 'pw_run.sh' }[kind];
  // Playwright's own revision first: WebKit and Firefox speak a per-revision protocol.
  const own = require('playwright')[kind].executablePath().match(/(?:chromium|firefox|webkit)-\d+/)[0];
  const dirs = fs.readdirSync(root).filter((d) => new RegExp(`^${kind}-\\d+$`).test(d)).sort((a, b) => (b === own) - (a === own) || b.localeCompare(a));
  return require('playwright')[kind].launch({ ...opts, executablePath: path.join(root, dirs[0], bin) });
}

async function signedIn(browser, url, watch, who, endpoint, data, opts) {
  const ctx = await browser.newContext(opts);
  const res = await ctx.request.post(`${url}/api/auth/${endpoint}`, { data, headers: { origin: url } });
  const { user } = await res.json();
  if (!user) throw new Error(`${endpoint}: ${res.status()}`);
  await ctx.addInitScript((u) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('gvn_user', JSON.stringify(u)); sessionStorage.setItem('seeded', '1'); }
    localStorage.setItem('gomoku_click_mode', 'single');
  }, user);
  const page = await ctx.newPage();
  watch(page, who);
  await page.goto(`${url}/v2/`);
  await page.waitForSelector('[data-testid=rooms-section]');
  return { ctx, page, user };
}
const guest = (b, url, watch, who, opts) => signedIn(b, url, watch, who, 'guest', {}, opts);
async function member(b, url, watch, who, opts) {
  const username = `${who}_${Date.now().toString(36)}`; const password = 'testpass123';
  return { ...(await signedIn(b, url, watch, who, 'register', { username, password, displayName: `${who} member` }, opts)), username, password };
}

async function poll(fn, want, timeout = 8000) {
  const end = Date.now() + timeout;
  for (;;) {
    let v; try { v = await fn(); } catch { v = undefined; }
    if (v === want) return true;
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * Opens a room the way a player does (#604): Phòng → "Mở bàn" → the modal, without walls so any cell is free.
 * The link is clicked from script: on a phone viewport the header links are hidden behind the tab bar.
 */
async function createRoom(page, { rated = false } = {}) {
  await page.waitForSelector('.pnav__links a[href$="/#rooms"]', { state: 'attached' });
  await page.$eval('.pnav__links a[href$="/#rooms"]', (a) => a.click());
  await page.click('[data-testid=open-create-modal]');
  const m = '[data-testid=modal-create-room]';
  const mode = `${m} select[name=roomMode]`;
  if (await page.isEnabled(mode)) await page.selectOption(mode, rated ? 'rated' : 'friendly');
  // v1's toggle switch (#604): the checkbox is hidden, the user clicks the slider.
  if (await page.locator(`${m} input[type=checkbox]`).first().isChecked()) await page.locator(`${m} .toggle-slider`).first().click();
  await page.selectOption(`${m} select[name=timerMode]`, 'per_game');
  await page.fill(`${m} input[type=number] >> nth=0`, '600');
  await page.click('[data-testid=modal-create-submit]');
  await page.waitForSelector('[data-testid=sit-1]');
}

/** A creates a room in v2 and sits on 1, B joins by link and sits on 2, both press start. */
async function startGame(a, b, url, { rated = false } = {}) {
  await createRoom(a, { rated });
  const u = new URL(a.url());
  await a.click('[data-testid=sit-1]');
  await b.goto(url + u.pathname + u.search);
  await b.click('[data-testid=sit-2]');
  await a.click('[data-testid=ready]');
  await b.click('[data-testid=ready]');
  for (const p of [a, b]) await p.waitForSelector('.v2-room[data-status=ongoing]');
  return { roomPath: u.pathname + u.search };
}

/** Board cell → click, from the SVG's own viewBox: 40 units a cell, coordinates margin on the low side. */
async function clickCell(page, x, y) {
  await page.waitForFunction(() => { const b = document.getElementById('game-canvas')?.__gboard; return b && b.geo && b.isMyTurn && !b.optimisticStone; });
  const pos = await page.evaluate(([cx, cy]) => {
    const svg = document.getElementById('game-canvas'); const g = svg.__gboard.geo; const r = svg.getBoundingClientRect();
    return { x: r.left + (g.m + (cx + 0.5) * 40 - g.vx) * (r.width / g.VW), y: r.top + (g.m + (cy + 0.5) * 40 - g.vy) * (r.height / g.VH) };
  }, [x, y]);
  await page.mouse.click(pos.x, pos.y);
}

module.exports = { arg, boot, launch, guest, member, startGame, clickCell, poll, createRoom };
