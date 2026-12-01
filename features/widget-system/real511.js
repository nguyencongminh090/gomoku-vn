// #511 real-browser pass: own server on :3101 with a throwaway DB (never server/db/gomoku.db),
// every page that uses the shared widgets × 6 themes × desktop/phone. Writes screenshots + real511.json.
// Run: node features/widget-system/real511.js   (kills only the server pid it started)
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const OUT = path.join(__dirname, 'screenshots', '511-real');
const DB = path.join(os.tmpdir(), `gvn-511-${process.pid}.db`);
const B = 'http://localhost:3101';
const PAGES = ['/', '/#rooms', '/?tab=tournaments', '/settings.html#appearance', '/puzzles', '/settings.html', '/social.html', '/clubs.html', '/rankings.html', '/diagnostic.html', '/tournament.html', '/puzzles/new', '/puzzles/mine', '/room.html'];
const THEMES = [['arena', 'dark'], ['arena', 'light'], ['zen', 'dark'], ['zen', 'light'], ['bento', 'dark'], ['bento', 'light']];
const VPS = [['desktop', 1280, 900], ['phone', 390, 844]];
const SHOT_THEMES = new Set(['arena/light', 'zen/dark', 'bento/light']);

const probe = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3])).concat(1);
  const bgOf = (el) => { const st = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) st.push(rgba(getComputedStyle(n).backgroundColor)); let c = rgba(getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim() || '#000'); for (let i = st.length - 1; i >= 0; i--) c = over(st[i], c); return c; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]'); };
  const SEL = ['.mseg__opt[aria-pressed="true"]', '.mseg__opt[aria-current="page"]', '.pseg__opt.is-active', '.gset-segment__opt.is-active', '.pchip[aria-pressed="true"]', '.pchip[aria-selected="true"]', '.pchip.is-active', '.filter-pill.is-active', '.ui-chip[aria-pressed="true"]', '.pz-chip.is-active', '.ptab[aria-selected="true"]', '.ptab.is-active', '.vtab[aria-selected="true"]', '.ui-tab[aria-selected="true"]'];
  const fails = [];
  let n = 0;
  for (const el of document.querySelectorAll(SEL.join(','))) {
    if (!vis(el) || el.disabled) continue; n++;
    const bg = bgOf(el); const fg = over(rgba(getComputedStyle(el).color), bg);
    const m = getComputedStyle(el).boxShadow.match(/(rgba?\([^)]*\)|color\([^)]*\))\s+0px 0px 0px [\d.]+px inset/);
    const ring = m ? over(rgba(m[1]), bg) : null;
    const t = ratio(fg, bg); const r = ring ? ratio(ring, bgOf(el.parentElement)) : 0;   // the ring is the state cue: vs what surrounds the chip
    if (t < 4.5) fails.push(`${el.className} text ${t.toFixed(2)}`);
    if (r < 3) fails.push(`${el.className} ring ${r.toFixed(2)}`);
  }
  for (const el of document.querySelectorAll('.ui-btn,.pbtn,.mbtn,.mtbtn,.vbtn,.gset-btn,.pchip,.mseg__opt,.pseg__opt,.ptab,.vtab,.filter-pill')) {
    if (!vis(el) || el.disabled || !el.textContent.trim()) continue;
    const bg = bgOf(el); const t = ratio(over(rgba(getComputedStyle(el).color), bg), bg);
    if (t < 4.5) fails.push(`${el.className.split(' ').slice(0, 2).join('.')} "${el.textContent.trim().slice(0, 14)}" text ${t.toFixed(2)}`);
  }
  const small = innerWidth < 600 ? [...document.querySelectorAll('.pchip,.mseg__opt,.pseg__opt,.ui-btn,.pbtn,.mbtn,.mtbtn,.ptab,.vtab,.filter-pill,.gset-segment__opt')].filter(vis).filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => `${e.className.split(' ')[0]} ${Math.round(e.getBoundingClientRect().height)}`) : [];
  return { selected: n, fails: [...new Set(fails)], small: [...new Set(small)] };
};

process.on('unhandledRejection', (e) => { if (!/handleJavaScriptDialog|Target closed|not attached/i.test(String(e))) { console.error(e); process.exit(1); } });
process.on('uncaughtException', (e) => { if (!/handleJavaScriptDialog|Target closed|not attached/i.test(String(e))) { console.error(e); process.exit(1); } });
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const race = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout ' + what)), ms))]);
  const log = (m) => fs.appendFileSync(path.join(OUT, 'progress.log'), m + '\n');
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: '3101', GOMOKU_DB_PATH: DB, CORS_ORIGIN: B }, stdio: ['ignore', 'pipe', 'pipe'] });
  const bye = () => { try { srv.kill('SIGTERM'); } catch (e) { /* gone */ } for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true }); };
  process.on('exit', bye);
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(1));
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/login.html'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
  const browser = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const base = await browser.newContext();
  const reg = await base.request.post(B + '/api/auth/register', { data: { username: 'w511' + (Date.now() % 1e6), password: 'Passw0rd!x', displayName: 'Widget 511' }, headers: { origin: B } });
  const user = (await reg.json()).user;
  const state = await base.storageState();
  const report = {};
  for (const [vp, w, h] of VPS) for (const [skin, mode] of THEMES) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, locale: 'vi-VN' });
    await ctx.addCookies([{ name: 'gvn_skin', value: skin, url: B }, { name: 'gvn_mode', value: mode, url: B }]);
    await ctx.addInitScript((u) => { localStorage.setItem('gvn_user', JSON.stringify({ userId: u.userId, displayName: 'Widget 511', isGuest: false })); }, user);
    for (const pg of PAGES) {
      const page = await ctx.newPage(); const errs = [];
      page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
      page.on('dialog', (d) => d.dismiss().catch(() => {}));
      page.on('console', (m) => m.type() === 'error' && !/401|404|socket|WebSocket/i.test(m.text()) && errs.push(m.text().slice(0, 120)));
      await page.goto(B + pg, { waitUntil: 'load', timeout: 15000 }).catch((e) => errs.push('goto ' + e.message.slice(0, 80)));
      await page.waitForTimeout(900);
      const res = await race(page.evaluate(probe), 8000, 'probe').catch((e) => ({ err: String(e).slice(0, 80) }));
      report[`${vp}|${skin}/${mode}|${pg}`] = { url: page.url().replace(B, ''), ...res, errs };
      if (SHOT_THEMES.has(`${skin}/${mode}`)) await page.screenshot({ path: path.join(OUT, `${vp}-${skin}-${mode}-${pg.replace(/[/.]+/g, '_') || 'lobby'}.png`), fullPage: vp === 'phone' ? false : true, timeout: 10000 }).catch((e) => errs.push('shot ' + String(e).slice(0, 60)));
      await race(page.close({ runBeforeUnload: false }), 5000, 'close').catch(() => {});
      log(`${vp} ${skin}/${mode} ${pg} ${res.err || 'ok'}`);
    }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(__dirname, 'screenshots', '511-real', 'real511.json'), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(OUT, 'summary.txt'), Object.entries(report).filter(([, v]) => (v.fails && v.fails.length) || (v.small && v.small.length) || v.errs.length || v.err).map(([k, v]) => k + ' → ' + v.url + ' ' + JSON.stringify({ f: v.fails, s: v.small, e: v.errs, x: v.err })).join('\n'));
  for (const [k, v] of Object.entries(report)) if ((v.fails && v.fails.length) || (v.small && v.small.length) || v.errs.length || v.err) console.log(k, '→', v.url, JSON.stringify({ f: v.fails, s: v.small, e: v.errs, x: v.err }));
  console.log('pages×themes×vps:', Object.keys(report).length, 'selected controls checked:', Object.values(report).reduce((a, v) => a + (v.selected || 0), 0));
  process.exit(0);
})();
