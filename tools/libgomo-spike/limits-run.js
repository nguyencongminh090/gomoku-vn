'use strict';
// Task 6: stop / deadline / size. Multi build can stop; single build cannot (profile can_stop=false) and relies on timeout_turn / terminate.
const fs = require('fs');
const zlib = require('zlib');
const { chromium } = require('playwright-core');
const { start } = require('./serve');
const { CASES } = require('./cases');
const { libgomoCall } = require('./libgomo-map');

const SINGLE_CAPS = '\ncapabilities can_stop=false\n';
const long = (variant) => {
  const c = libgomoCall({ ...CASES.find((x) => x.id === 'freestyle-one-stone'), purpose: 'analysis', opts: { maxNode: 5000000 } });
  c.limits = { maxNodes: 2000000000 };
  if (variant === 'multi') c.options.threadCount = 2;
  return c;
};

async function main() {
  const { server, port } = await start();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  const out = {};

  // multi: canStop true, stop() ends a long search with a best move
  {
    const h = await page.evaluate(() => window.spike.open({ variant: 'multi', gomo: true }));
    out.multiCaps = (await page.evaluate(([id]) => window.spike.gcall(id, 'capabilities'), [h.id])).result;
    const call = long('multi');
    out.multiStop = await page.evaluate(async ([id, c]) => {
      const s = window.spike; const hd = s.handles.get(id);
      await s.gcall(id, 'setRules', c.rules); await s.gcall(id, 'setOptions', c.options);
      const st = await s.gcall(id, 'startSearch', c.position, c.limits);
      await new Promise((r) => setTimeout(r, 1500));
      const beforeBest = hd.events.some((e) => e.json.type === 'bestMove');
      const t0 = performance.now();
      const sr = await s.gcall(id, 'stop');
      const got = await s.waitFor2(hd, () => hd.events.some((e) => e.json.type === 'bestMove'), 5000);
      return { start: st.result.ok, bestBeforeStop: beforeBest, stop: sr.result, bestAfterStop: got, stopToBestMs: Math.round(performance.now() - t0), events: hd.events.length };
    }, [h.id, call]);
    await page.evaluate((id) => window.spike.close(id), h.id);
  }

  // single: canStop false; timeout_turn ends the search by itself; terminate() kills the Worker
  {
    const h = await page.evaluate(() => window.spike.open({ variant: 'single', gomo: true, profileSuffix: '\ncapabilities can_stop=false\n' }));
    out.singleCaps = (await page.evaluate(([id]) => window.spike.gcall(id, 'capabilities'), [h.id])).result;
    const call = long('single'); call.limits = { turnTimeMs: 500 };
    const r = await page.evaluate(([id, c]) => window.spike.runGomo(id, c, 20000), [h.id, call]);
    out.singleTimeout = { ok: r.ok, ms: Math.round(r.ms), sentTimeout: r.api.sent.filter((u) => /timeout_turn/i.test(u)), stopResult: (await page.evaluate(([id]) => window.spike.gcall(id, 'stop'), [h.id])).result };
    // terminate path
    out.terminate = await page.evaluate(async ([id]) => {
      const s = window.spike; const hd = s.handles.get(id);
      const res = await s.gcall(id, 'terminateSelf');
      await s.waitFor2(hd, () => hd.terminated, 1000);
      const state = await s.gcall(id, 'state');
      hd.worker.terminate();
      let answered = true;
      const t = await Promise.race([s.gcall(id, 'state').then(() => 'answered'), new Promise((r) => setTimeout(() => r('dead'), 500))]);
      return { hook: hd.terminated, state: state.result.state, afterWorkerTerminate: t };
    }, [h.id]);
  }

  // size and overhead
  const wasm = fs.readFileSync(`${__dirname}/vendor/gomo.wasm`); const glue = fs.readFileSync(`${__dirname}/vendor/gomo.js`); const tr = fs.readFileSync(`${__dirname}/vendor/worker_transport.mjs`);
  out.size = { gomoWasmRaw: wasm.length, gomoWasmGzip: zlib.gzipSync(wasm).length, gomoGlueRaw: glue.length, gomoGlueGzip: zlib.gzipSync(glue).length, transportRaw: tr.length };
  out.size.totalRaw = out.size.gomoWasmRaw + out.size.gomoGlueRaw + out.size.transportRaw;
  out.size.totalGzip = out.size.gomoWasmGzip + out.size.gomoGlueGzip + zlib.gzipSync(tr).length;
  out.size.budgetRaw = 524288; out.size.overBudgetRaw = out.size.totalRaw - out.size.budgetRaw; out.size.withinBudget = out.size.totalRaw <= out.size.budgetRaw;
  const inits = []; let gomoMem = require('./wasm-mem').memory(`${__dirname}/vendor/gomo.wasm`);
  for (let i = 0; i < 5; i++) {
    const a = await page.evaluate(() => window.spike.open({ variant: 'single' }));
    const b = await page.evaluate(() => window.spike.open({ variant: 'single', gomo: true }));
    inits.push({ legacy: a.initMs, gomo: b.initMs });
    await page.evaluate(([x, y]) => { window.spike.close(x); window.spike.close(y); }, [a.id, b.id]);
  }
  const med = (xs) => xs.sort((p, q) => p - q)[Math.floor(xs.length / 2)];
  out.init = { legacyMedianMs: Math.round(med(inits.map((i) => i.legacy))), gomoMedianMs: Math.round(med(inits.map((i) => i.gomo))), gomoWasmMemory: gomoMem };
  const live = JSON.parse(fs.readFileSync(`${__dirname}/dist/live.json`, 'utf8')).rows;
  const deltas = live.filter((r) => r.legacyMs !== undefined).map((r) => r.gomoMs - r.legacyMs);
  out.perSearch = { medianDeltaMs: med(deltas.slice()), minDeltaMs: Math.min(...deltas), maxDeltaMs: Math.max(...deltas), cases: deltas.length, note: 'gomo path minus legacy path wall time, includes 3 API round trips and Worker messages; search noise included' };
  fs.writeFileSync(`${__dirname}/dist/limits.json`, JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  await browser.close(); server.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
