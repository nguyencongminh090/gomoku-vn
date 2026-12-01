// #516 real-browser check: folder section tabs on Settings, Admin, Login, Tournament, Room, Tournament-match.
// Per row: selected tab bg == panel bg, tab bottom touches the panel, brand top edge contrast vs tab + strip, row overflow.
// Own server on :3103 with a throwaway DB (never server/db/gomoku.db). Run: node features/widget-system/tabs516.js [outDir]
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const Database = require(path.join(ROOT, 'node_modules', 'better-sqlite3'));
const OUT = process.argv[2] || path.join(__dirname, 'screenshots', '516-tabs');
const DB = path.join(os.tmpdir(), `gvn-516-${process.pid}.db`);
const B = 'http://localhost:3103';
const THEMES = [['arena', 'dark'], ['arena', 'light'], ['zen', 'dark'], ['zen', 'light'], ['bento', 'dark'], ['bento', 'light']];
const VPS = [['desktop', 1280, 900], ['tablet900', 900, 1000], ['phone390', 390, 844], ['phone360', 360, 740]];
// [name, url, row selector, panel selector (the element the selected tab must merge into)]
const ONLY = process.env.ONLY;
const PAGES = [
  ['settings', '/settings.html', '#st-tabs', '.pset__panel:not([hidden])'],
  ['admin', '/admin.html', '#adm-tabs', '#adm-tabs ~ [role="tabpanel"]:not([hidden])'],
  ['login', '/login.html', 'nav.tabs', '.panel.active'],
  ['tournament', '/tournament.html', '.sub-tabs', '.sub-tab-panel.is-active'],
  ['room', '/room.html', '.sidebar-tabs', '.tab-content--active'],
];
function probe([rowSel, panelSel]) {
  const rgb = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (c) => { const v = rgb(c).map((n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const opaque = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (rgb(c).length && !/rgba\(.*, 0\)$/.test(c) && c !== 'transparent') return c; } return getComputedStyle(document.body).backgroundColor; };
  const row = document.querySelector(rowSel); if (!row || !row.offsetParent) return { missing: true };
  const sel = row.querySelector('[aria-selected="true"], .is-active, .active, .tab-btn--active');
  const panel = document.querySelector(panelSel);
  const rs = getComputedStyle(row); const ss = getComputedStyle(sel);
  const edge = ss.boxShadow.match(/(rgba?\([^)]*\)|color\([^)]*\))/)[1];
  const out = { overflow: row.scrollWidth - row.clientWidth, tabH: Math.round(sel.getBoundingClientRect().height),
    tabBg: ss.backgroundColor, stripBg: rs.backgroundColor, edgeVsTab: cr(edge, ss.backgroundColor), edgeVsStrip: cr(edge, rs.backgroundColor),
    tabVsStrip: cr(ss.backgroundColor, rs.backgroundColor),
    labelVsStrip: Math.min(...[...row.querySelectorAll('[role="tab"]')].filter((t) => t !== sel && t.offsetParent).map((t) => cr(getComputedStyle(t).color, rs.backgroundColor))) };
  if (panel) { const pb = opaque(panel); out.panelBg = pb; out.merge = cr(pb, ss.backgroundColor); out.gap = Math.round(panel.getBoundingClientRect().top - sel.getBoundingClientRect().bottom); }
  return out;
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: '3103', GOMOKU_DB_PATH: DB, CORS_ORIGIN: B }, stdio: 'ignore' });
  const bye = () => { try { srv.kill('SIGTERM'); } catch (e) { /* gone */ } for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true }); };
  process.on('exit', bye);
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/login.html'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
  const browser = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const base = await browser.newContext();
  const reg = await base.request.post(B + '/api/auth/register', { data: { username: 'w516' + (Date.now() % 1e6), password: 'Passw0rd!x', displayName: 'Widget 516' }, headers: { origin: B } });
  const user = (await reg.json()).user; const state = await base.storageState();
  { const db = new Database(DB); db.prepare("UPDATE users SET role='admin' WHERE id=?").run(user.userId); db.close(); }
  // one real room (lobby intent), reused by every room context below
  let roomUrl;
  { const ctx = await browser.newContext({ storageState: state, locale: 'vi-VN' });
    await ctx.addInitScript((u) => { localStorage.setItem('gvn_user', JSON.stringify({ userId: u.userId, displayName: 'Widget 516', isGuest: false })); sessionStorage.setItem('gvn_room_intent', JSON.stringify({ action: 'create', settings: {} })); }, user);
    const p = await ctx.newPage(); p.on('dialog', (d) => d.dismiss().catch(() => {}));
    await p.goto(B + '/room.html'); await p.waitForFunction(() => window.RoomState && RoomState.roomData && RoomState.roomData.roomId, null, { timeout: 15000 });
    roomUrl = '/room.html?id=' + encodeURIComponent(await p.evaluate(() => RoomState.roomData.roomId)); await ctx.close(); }
  PAGES.find((x) => x[0] === 'room')[1] = roomUrl;
  const bad = []; const report = {};
  for (const [name, url, rowSel, panelSel] of PAGES.filter((x) => !ONLY || x[0] === ONLY)) for (const [vp, w, h] of VPS) for (const [skin, mode] of THEMES) {
    const ctx = await browser.newContext({ storageState: name === 'login' ? undefined : state, viewport: { width: w, height: h }, locale: 'vi-VN' });
    await ctx.addCookies([{ name: 'gvn_skin', value: skin, url: B }, { name: 'gvn_mode', value: mode, url: B }]);
    if (name !== 'login') await ctx.addInitScript((u) => { localStorage.setItem('gvn_user', JSON.stringify({ userId: u.userId, displayName: 'Widget 516', isGuest: false })); }, user);
    const page = await ctx.newPage(); page.on('dialog', (d) => d.dismiss().catch(() => {}));
    // tournament needs a live tournament and redirects without one: the tab row + panel are static markup,
    // so load the page with its scripts blocked (skin-preload kept for the theme) to check the CSS.
    if (name === 'tournament') await page.route(/\.js(\?|$)/, (r) => (/skin-preload|session\.js/.test(r.request().url()) ? r.continue() : r.abort()));
    await page.goto(B + url, { waitUntil: 'load' }); await page.waitForTimeout(900);
    if (name === 'room' && w < 860) { await page.evaluate(() => document.body.classList.add('stage-sheet-open')); await page.waitForTimeout(400); }
    const key = `${name}|${vp}|${skin}/${mode}`;
    const res = page.url().startsWith(B + url.split('?')[0]) ? await page.evaluate(probe, [rowSel, panelSel]) : { redirected: page.url() };
    report[key] = res;
    if (res.missing || res.redirected) { bad.push(`${key} not shown (${res.redirected || 'row hidden'})`); await ctx.close(); continue; }
    if (res.overflow > 0) bad.push(`${key} row overflows ${res.overflow}px`);
    if (res.edgeVsTab < 3 || res.edgeVsStrip < 3) bad.push(`${key} edge contrast ${res.edgeVsTab}/${res.edgeVsStrip}`);
    if (res.panelBg && res.merge > 1.05) bad.push(`${key} tab ${res.tabBg} != panel ${res.panelBg}`);
    if (res.gap !== undefined && res.gap > 0) bad.push(`${key} gap ${res.gap}px tab→panel`);
    if (w < 860 && res.tabH < 44) bad.push(`${key} tab ${res.tabH}px < 44`);
    if (res.labelVsStrip < 4.5) bad.push(`${key} unselected label ${res.labelVsStrip}:1 on strip`);
    if (name === 'room') await page.screenshot({ path: path.join(OUT, `room-full-${vp}-${skin}-${mode}.png`) });
    const clipEl = await page.$(rowSel);
    const box = await clipEl.boundingBox();
    await page.screenshot({ path: path.join(OUT, `${name}-${vp}-${skin}-${mode}.png`), clip: { x: Math.max(0, box.x - 12), y: Math.max(0, box.y - 12), width: Math.min(w - Math.max(0, box.x - 12), box.width + 24), height: box.height + 90 } });
    // every other tab selected in turn (room/admin: dividers vs `order` + hidden tabs), screenshot each state
    if ((name === 'room' || name === 'admin') && skin !== 'zen') {
      const n = await page.$$eval(rowSel + ' > [role="tab"]', (ts) => ts.length);
      for (let i = 0; i < n; i++) try {
        const tab = (await page.$$(rowSel + ' > [role="tab"]'))[i];
        if (!(await tab.isVisible())) continue;
        // room: a spectator page leaves for the lobby a few seconds in, so switch the state classes directly (CSS check only)
        if (name === 'room') await tab.evaluate((el) => { for (const b of el.parentElement.children) b.classList.toggle('tab-btn--active', b === el); for (const c of document.querySelectorAll('.tab-content')) c.classList.toggle('tab-content--active', c.id === el.dataset.tab); });
        else { await tab.evaluate((el) => el.click()); await page.waitForTimeout(250); }
        const r2 = await page.evaluate(probe, [rowSel, panelSel]); const k2 = `${key}#${i}`; report[k2] = r2;
        if (r2.panelBg && r2.merge > 1.05) bad.push(`${k2} tab ${r2.tabBg} != panel ${r2.panelBg}`);
        if (r2.gap > 0) bad.push(`${k2} gap ${r2.gap}px`);
        const bx = await (await page.$(rowSel)).boundingBox();
        await page.screenshot({ path: path.join(OUT, `state-${name}-${vp}-${skin}-${mode}-${i}.png`), clip: { x: bx.x, y: bx.y, width: Math.min(bx.width, w - bx.x), height: bx.height + 6 } });
      } catch (e) { bad.push(`${key}#${i} state check stopped: ${e.message.split('\n')[0]}`); break; }
      if (!page.url().startsWith(B + url.split('?')[0])) bad.push(key + ' a tab click navigated to ' + page.url());
    }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'tabs516.json'), JSON.stringify(report, null, 1));
  console.log(bad.length ? bad.join('\n') : 'OK: every row merges into its panel, edge >=3:1, no overflow, 44px on phones');
  const ex = Object.entries(report).filter(([k]) => /desktop/.test(k)).map(([k, v]) => `${k} edge ${v.edgeVsTab}/${v.edgeVsStrip} merge ${v.merge} gap ${v.gap}`);
  console.log(ex.join('\n'));
  process.exit(0);
})();
