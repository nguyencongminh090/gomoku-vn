// #518 real-browser check: tournaments filter row, format select vs filter chips.
// Own server on :3104 with a throwaway DB (never server/db/gomoku.db). Run: node features/widget-system/filter518.js [outDir]
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const OUT = process.argv[2] || path.join(__dirname, 'screenshots', '518-filter');
const DB = path.join(os.tmpdir(), `gvn-518-${process.pid}.db`);
const B = 'http://localhost:3104';
const THEMES = [['arena', 'dark'], ['arena', 'light'], ['zen', 'dark'], ['zen', 'light'], ['bento', 'dark'], ['bento', 'light']];
const VPS = [['desktop', 1280, 900], ['phone390', 390, 844], ['phone360', 360, 740]];
const probe = () => {
  const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top), radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, pl: cs.paddingLeft }; };
  return { pill: r('.filter-pill:not(.is-active)'), select: r('#tournament-format-filter'), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: '3104', GOMOKU_DB_PATH: DB, CORS_ORIGIN: B }, stdio: 'ignore' });
  const bye = () => { try { srv.kill('SIGTERM'); } catch (e) { /* gone */ } for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true }); };
  process.on('exit', bye);
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/login.html'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
  const browser = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const base = await browser.newContext();
  const reg = await base.request.post(B + '/api/auth/register', { data: { username: 'w518' + (Date.now() % 1e6), password: 'Passw0rd!x', displayName: 'Widget 518' }, headers: { origin: B } });
  const user = (await reg.json()).user; const state = await base.storageState();
  const bad = []; const report = {};
  for (const [vp, w, h] of VPS) for (const [skin, mode] of THEMES) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, locale: 'vi-VN' });
    await ctx.addCookies([{ name: 'gvn_skin', value: skin, url: B }, { name: 'gvn_mode', value: mode, url: B }]);
    await ctx.addInitScript((u) => { localStorage.setItem('gvn_user', JSON.stringify({ userId: u.userId, displayName: 'Widget 518', isGuest: false })); }, user);
    const page = await ctx.newPage();
    await page.goto(B + '/index.html#tournaments', { waitUntil: 'load' }); await page.waitForTimeout(900);
    const res = await page.evaluate(probe); report[`${vp}|${skin}/${mode}`] = res;
    if (res.overflow > 0) bad.push(`${vp} ${skin}/${mode} page overflows ${res.overflow}px`);
    if (res.select.h !== res.pill.h || res.select.radius !== res.pill.radius || res.select.bg !== res.pill.bg) bad.push(`${vp} ${skin}/${mode} select ${JSON.stringify(res.select)} vs pill ${JSON.stringify(res.pill)}`);
    await page.locator('.filter-row').screenshot({ path: path.join(OUT, `${vp}-${skin}-${mode}.png`) });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'filter518.json'), JSON.stringify(report, null, 1));
  console.log(bad.length ? bad.join('\n') : 'OK: select matches the chips (height, radius, fill), no page overflow');
  for (const k of ['desktop|zen/light', 'phone390|zen/light', 'phone360|zen/light']) console.log(k, JSON.stringify(report[k]));
  process.exit(0);
})();
