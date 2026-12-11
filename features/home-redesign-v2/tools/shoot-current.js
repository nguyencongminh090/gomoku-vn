#!/usr/bin/env node
/* Screenshots of today's v2 pages (Home, Phòng, Giải đấu, Xếp hạng) as the style reference for this round.
 * Needs an isolated server: PORT=3107 GOMOKU_DB_PATH=<scratch>.db JWT_SECRET=x V2_ROOT=true node server/index.js
 * Usage: node features/home-redesign-v2/tools/shoot-current.js [outDir] */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.env.HR_BASE || 'http://localhost:3107';
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'shots', 'current'));
const EXE = '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1255/chrome-linux64/chrome';
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const auth = await browser.newContext({ baseURL: BASE });
  const reg = await auth.request.post('/api/auth/register', { data: { username: 'hr' + Date.now().toString(36), password: 'Passw0rd!x', displayName: 'Minh' }, headers: { origin: BASE } });
  if (!reg.ok()) throw new Error('register ' + reg.status());
  const user = (await reg.json()).user;
  const state = await auth.storageState();
  await auth.close();
  const pages = [['home', '/'], ['rooms', '/#rooms'], ['tournaments', '/tournaments'], ['rankings', '/rankings']];
  for (const signed of [true, false]) {
    for (const mode of ['light', 'dark']) {
      const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, storageState: signed ? state : undefined, locale: 'vi-VN', serviceWorkers: 'block' });
      await ctx.addInitScript(([u, m]) => { if (u) localStorage.setItem('gvn_user', JSON.stringify(u)); localStorage.setItem('gvn_color_mode', m); document.cookie = 'gvn_mode=' + m + ';path=/'; }, [signed ? { userId: user.userId, displayName: 'Minh', isGuest: false } : null, mode]);
      for (const [name, url] of (signed ? pages : pages.slice(0, 1))) {
        const page = await ctx.newPage();
        await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
        await page.waitForTimeout(1500);
        await page.screenshot({ path: path.join(OUT, `${name}-${signed ? 'in' : 'out'}-${mode}.png`) });
        await page.close();
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log('ok', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
