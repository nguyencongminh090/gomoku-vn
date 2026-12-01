// #515 real-browser check: Settings tab row — every tab's icon+label inside its own box (ring), row fits.
// Own server on :3102 with a throwaway DB (never server/db/gomoku.db). Run: node features/widget-system/tabs515.js [outDir]
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const OUT = process.argv[2] || path.join(__dirname, 'screenshots', '515-tabs');
const DB = path.join(os.tmpdir(), `gvn-515-${process.pid}.db`);
const B = 'http://localhost:3102';
const THEMES = [['arena', 'dark'], ['arena', 'light'], ['zen', 'dark'], ['zen', 'light'], ['bento', 'dark'], ['bento', 'light']];
const VPS = [['desktop', 1280, 900], ['phone390', 390, 844], ['phone360', 360, 740]];
const probe = () => {
  const row = document.getElementById('st-tabs');
  const out = { rowOverflow: row.scrollWidth - row.clientWidth, tabs: [] };
  for (const t of row.querySelectorAll('.ptab')) {
    t.setAttribute('aria-selected', 'true');   // measure every tab in the selected (ringed) look
    const r = t.getBoundingClientRect(); const ps = getComputedStyle(t);
    const inner = [...t.children].map((c) => c.getBoundingClientRect()).filter((c) => c.width > 0);   // hidden icons (≤520px) have no box
    const left = Math.min(...inner.map((c) => c.left)) - r.left; const right = r.right - Math.max(...inner.map((c) => c.right));
    out.tabs.push({ label: t.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), left: Math.round(left), right: Math.round(right), pad: ps.paddingLeft + '/' + ps.paddingRight });
    t.setAttribute('aria-selected', String(t.id === 'tab-profile'));
  }
  return out;
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: '3102', GOMOKU_DB_PATH: DB, CORS_ORIGIN: B }, stdio: 'ignore' });
  const bye = () => { try { srv.kill('SIGTERM'); } catch (e) { /* gone */ } for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true }); };
  process.on('exit', bye);
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/login.html'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
  const browser = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const base = await browser.newContext();
  const reg = await base.request.post(B + '/api/auth/register', { data: { username: 'w515' + (Date.now() % 1e6), password: 'Passw0rd!x', displayName: 'Widget 515' }, headers: { origin: B } });
  const user = (await reg.json()).user; const state = await base.storageState();
  const bad = []; const report = {};
  for (const [vp, w, h] of VPS) for (const [skin, mode] of THEMES) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, locale: 'vi-VN' });
    await ctx.addCookies([{ name: 'gvn_skin', value: skin, url: B }, { name: 'gvn_mode', value: mode, url: B }]);
    await ctx.addInitScript((u) => { localStorage.setItem('gvn_user', JSON.stringify({ userId: u.userId, displayName: 'Widget 515', isGuest: false })); }, user);
    const page = await ctx.newPage();
    await page.goto(B + '/settings.html', { waitUntil: 'load' }); await page.waitForTimeout(800);
    const res = await page.evaluate(probe); report[`${vp}|${skin}/${mode}`] = res;
    if (res.rowOverflow > 0) bad.push(`${vp} ${skin}/${mode} row overflows ${res.rowOverflow}px`);
    for (const t of res.tabs) if (t.left < 6 || t.right < 6) bad.push(`${vp} ${skin}/${mode} "${t.label}" inner gap L${t.left} R${t.right}`);
    await page.locator('#st-tabs').screenshot({ path: path.join(OUT, `${vp}-${skin}-${mode}.png`) });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'tabs515.json'), JSON.stringify(report, null, 1));
  console.log(bad.length ? bad.join('\n') : 'OK: all tabs keep ≥6px inside the box, no row overflow');
  console.log('sample', JSON.stringify(report['desktop|zen/light'].tabs), 'phone360 overflow', report['phone360|zen/light'].rowOverflow);
  process.exit(0);
})();
