// #517 real-browser check: Settings › Giao diện › Bàn cờ layout (preview size, swatch size).
// Own server on :3103 with a throwaway DB (never server/db/gomoku.db). Run: node features/widget-system/tabs515.js [outDir]
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const OUT = process.argv[2] || path.join(__dirname, 'screenshots', '517-board');
const DB = path.join(os.tmpdir(), `gvn-517-${process.pid}.db`);
const B = 'http://localhost:3103';
const THEMES = [['arena', 'dark'], ['arena', 'light'], ['zen', 'dark'], ['zen', 'light'], ['bento', 'dark'], ['bento', 'light']];
const VPS = [['desktop', 1280, 900], ['phone390', 390, 844], ['phone360', 360, 740]];
const probe = () => {
  const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
  return { col: r('.pboard__preview'), box: r('.pboard__board'), svg: r('.pboard__board svg'), swatch: r('.pboard__swatch'), controls: r('.pboard__controls'), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: '3103', GOMOKU_DB_PATH: DB, CORS_ORIGIN: B }, stdio: 'ignore' });
  const bye = () => { try { srv.kill('SIGTERM'); } catch (e) { /* gone */ } for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true }); };
  process.on('exit', bye);
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/login.html'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
  const browser = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const base = await browser.newContext();
  const reg = await base.request.post(B + '/api/auth/register', { data: { username: 'w517' + (Date.now() % 1e6), password: 'Passw0rd!x', displayName: 'Widget 517' }, headers: { origin: B } });
  const user = (await reg.json()).user; const state = await base.storageState();
  const bad = []; const report = {};
  for (const [vp, w, h] of VPS) for (const [skin, mode] of THEMES) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, locale: 'vi-VN' });
    await ctx.addCookies([{ name: 'gvn_skin', value: skin, url: B }, { name: 'gvn_mode', value: mode, url: B }]);
    await ctx.addInitScript((u) => { localStorage.setItem('gvn_user', JSON.stringify({ userId: u.userId, displayName: 'Widget 517', isGuest: false })); }, user);
    const page = await ctx.newPage();
    await page.goto(B + '/settings.html', { waitUntil: 'load' }); await page.waitForTimeout(500);
    await page.click('#tab-look'); await page.waitForTimeout(500);
    const res = await page.evaluate(probe); report[`${vp}|${skin}/${mode}`] = res;
    if (res.overflow > 0) bad.push(`${vp} ${skin}/${mode} page overflows ${res.overflow}px`);
    if (res.svg.w < res.box.w - 24) bad.push(`${vp} ${skin}/${mode} preview ${res.svg.w}px in a ${res.box.w}px box`);
    await page.locator('.pboard').screenshot({ path: path.join(OUT, `${vp}-${skin}-${mode}.png`) });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'board517.json'), JSON.stringify(report, null, 1));
  console.log(bad.length ? bad.join('\n') : 'OK: preview fills its box, no page overflow');
  for (const k of ['desktop|zen/light', 'phone390|zen/light', 'phone360|zen/light']) console.log(k, JSON.stringify(report[k]));
  process.exit(0);
})();
