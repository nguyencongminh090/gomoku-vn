const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
const ROOT = '/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn';
const OUT = ROOT + '/features/widget-system/screenshots/511-candidates';
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
}).listen(0, async () => {
  const base = `http://127.0.0.1:${srv.address().port}/features/widget-system/candidates-511.html`;
  const b = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const errs = [];
  const results = {};
  for (const mode of ['light', 'dark']) for (const cand of ['cur', 'a', 'b', 'c']) for (const skin of ['arena', 'zen', 'bento']) for (const w of [960, 390]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    pg.on('response', (r) => r.status() >= 400 && errs.push('HTTP ' + r.status() + ' ' + r.url())); pg.on('pageerror', (e) => errs.push(String(e)));
    await pg.goto(`${base}?tile=1&skin=${skin}&mode=${mode}&cand=${cand}`); await pg.waitForFunction(() => window.__contrast);
    if (w === 960) results[`${cand}/${skin}/${mode}`] = await pg.evaluate(() => window.__contrast);
    if (skin === 'arena' || process.env.ALL) await pg.screenshot({ path: `${OUT}/${cand}-${skin}-${mode}-${w}.png`, fullPage: true });
    // phone touch floor check
    if (w === 390) { const hs = await pg.$$eval('.mseg__opt,.ui-btn,.ui-chip,.ui-input,.ui-select,.mtbtn', (els) => els.map((e) => [e.className, e.getBoundingClientRect().height])); const low = hs.filter((x) => x[1] < 44); if (low.length) errs.push(`${cand}/${skin}/${mode} phone <44: ${JSON.stringify(low)}`); }
    await pg.close();
  }
  for (const mode of ['light', 'dark']) for (const vp of ['desktop', 'phone']) {
    const pg = await b.newPage({ viewport: { width: 1600, height: 1000 } });
    await pg.goto(`${base}?mode=${mode}&vp=${vp}`); await pg.evaluate(() => document.querySelectorAll('iframe').forEach((f) => f.loading = 'eager'));
    await pg.waitForTimeout(2500); await pg.screenshot({ path: `${OUT}/overview-${mode}-${vp}.png`, fullPage: true }); await pg.close();
  }
  await b.close(); srv.close();
  fs.writeFileSync(OUT + '/contrast.json', JSON.stringify(results, null, 1));
  const fails = []; for (const [k, rows] of Object.entries(results)) for (const r of rows) if (r.r < r.min) fails.push(`${k}  ${r.n} ${r.r}<${r.min}`);
  console.log('errors:', errs.length ? errs.join('\n') : 'none'); console.log('contrast fails:\n' + fails.join('\n'));
});
