'use strict';
// Task 4 smoke: both Rapfi builds + gomo in one classic Worker, search the empty board, get info events and a best move.
const { chromium } = require('playwright-core');
const { start } = require('./serve');
const { CASES } = require('./cases');
const { libgomoCall } = require('./libgomo-map');
(async () => {
  const { server, port } = await start();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  console.log(await page.evaluate(() => window.spike.info()));
  const call = libgomoCall(CASES.find((c) => c.id === 'freestyle-empty'));
  call.options.threadCount = 1; call.limits = { maxNodes: 2000 };
  for (const variant of ['single', 'multi']) {
    const h = await page.evaluate((v) => window.spike.open({ variant: v, gomo: true }), variant);
    const r = await page.evaluate(([id, c]) => window.spike.runGomo(id, c, 30000), [h.id, call]);
    const info = r.events.filter((e) => e.type === 'info').length;
    const best = r.events.filter((e) => e.type === 'bestMove').pop();
    console.log(variant, 'init', Math.round(h.initMs), 'ms', 'ok', r.ok, 'info', info, 'best', JSON.stringify(best && best.coord), 'state', JSON.stringify(r.api.state), 'units', JSON.stringify(r.api.sent));
    await page.evaluate((id) => window.spike.close(id), h.id);
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
