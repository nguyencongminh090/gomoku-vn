'use strict';
// Comparison C: real Rapfi in a headless Chrome Worker, driven by the legacy JS lines and by libgomo on the same positions.
// Usage: node tools/libgomo-spike/live-run.js [caseId ...]   (static server only, never the app server or its DB)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { start } = require('./serve');
const { CASES } = require('./cases');
const { jsJob, libgomoCall } = require('./libgomo-map');
const { jsSide, lgSide, FATAL_ERROR } = require('./parity-events');
const { groupCommands } = require(path.resolve(__dirname, 'vendor/legacy/server/engine/transports/ClientWasmTransport'));

const TIMEOUT = 90000;
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const xy = (k) => { const [x, y] = k.split(',').map(Number); return { x, y }; };

async function legacyRun(page, c, variant, { nbest1 = false } = {}) {
  const lines = jsJob(c).lines.map((l) => (nbest1 && /^YXNBEST \d+$/.test(l) ? 'YXNBEST 1' : l));
  const units = groupCommands(lines);
  const h = await page.evaluate((v) => window.spike.open({ variant: v }), variant);
  const r = await page.evaluate(([id, u, t]) => window.spike.runLegacy(id, u, t), [h.id, units, TIMEOUT]);
  await page.evaluate((id) => window.spike.close(id), h.id);
  const js = jsSide(r.lines, c.state.moves);
  return { ok: r.ok, ms: r.ms, best: js.best, pvs: js.pvs, errors: js.errors, units };
}

async function gomoRun(page, c, variant, profileSuffix = '') {
  const call = libgomoCall(c);
  const h = await page.evaluate(([v, ps]) => window.spike.open({ variant: v, gomo: true, profileSuffix: ps }), [variant, profileSuffix]);
  const r = await page.evaluate(([id, cl, t]) => window.spike.runGomo(id, cl, t), [h.id, call, TIMEOUT]);
  const lg = lgSide(r.events);
  return { handle: h, ok: r.ok, ms: r.ms, api: r.api, events: r.events, best: lg.best, pvs: lg.pvs, lgMessages: lg.messages, call };
}

const same = (a, b) => a.best === b.best && a.pvs.length === b.pvs.length && a.pvs.every((p, i) => p.move === b.pvs[i].move && p.cp === b.pvs[i].cp && p.mate === b.pvs[i].mate && p.pv.join() === b.pvs[i].pv.join());

async function main() {
  const wanted = process.argv.slice(2);
  const cases = CASES.filter((c) => !wanted.length || wanted.includes(c.id));
  const { server, port } = await start();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  const rows = [];
  for (const c of cases) {
    const row = { id: c.id, purpose: c.purpose, notes: [] };
    try {
      const a1 = await legacyRun(page, c, 'single');
      const a2 = await legacyRun(page, c, 'single');
      row.legacyStable = same(a1, a2);
      const g = await gomoRun(page, c, 'single');
      row.legacyBest = a1.best; row.gomoBest = g.best; row.legacyMs = Math.round(a1.ms); row.gomoMs = Math.round(g.ms);
      row.apiOk = ['setRules', 'setOptions', 'startSearch'].every((k) => g.api[k] && g.api[k].ok);
      if (!row.apiOk) row.notes.push(`API: ${JSON.stringify(g.api)}`);
      row.boardUnits = g.api.sent.filter((u) => /^(YX)?BOARD\n/.test(u)).length;
      // same-search comparison
      const randomByDesign = g.call.cfg.STRENGTH < 100; // Rapfi weakens by random move choice
      const mateOnly = !row.legacyStable || randomByDesign;
      if (randomByDesign) row.notes.push('STRENGTH < 100 is random by design: tolerance');
      const cmp = { ...a1, pvs: a1.pvs.slice(0, g.pvs.length || 1) };
      row.sameMove = a1.best === g.best;
      row.sameEval = a1.pvs.length && g.pvs.length ? a1.pvs[0].cp === g.pvs[0].cp && a1.pvs[0].mate === g.pvs[0].mate : null;
      row.sameLine = a1.pvs.length && g.pvs.length ? a1.pvs[0].pv.join() === g.pvs[0].pv.join() : null;
      row.pvCount = { legacy: a1.pvs.length, gomo: g.pvs.length };
      if (!row.legacyStable) row.notes.push('legacy path not repeatable: tolerance (compare forced/mate moves only)');
      // distance rule (review focus 2)
      const st = c.state;
      if (/^wall-second-move|^wall-hint/.test(c.id)) {
        const first = st.moves[0];
        const dist = (best) => cheb(xy(best), first);
        if (st.moves.length === 2) { row.distLegacy = dist(a1.best); row.distGomo = dist(g.best); }
        else if (st.moves.length === 1) {
          const reply = (r) => (r.pvs[0] && r.pvs[0].pv[1] ? cheb(xy(r.pvs[0].pv[1]), first) : null);
          row.distLegacy = reply(a1); row.distGomo = reply(g);
        }
      }
      if (c.blocked) row.blockedRespected = { legacy: a1.best !== `${c.blocked[0].x},${c.blocked[0].y}`, gomo: g.best !== `${c.blocked[0].x},${c.blocked[0].y}` };
      if (row.pvCount.legacy > row.pvCount.gomo && g.pvs.length) {
        // isolate the nbest request: rerun legacy with YXNBEST 1
        const b1 = await legacyRun(page, c, 'single', { nbest1: true });
        row.nbest1 = { best: b1.best, sameMove: b1.best === g.best, sameEval: b1.pvs[0] && g.pvs[0] ? b1.pvs[0].cp === g.pvs[0].cp && b1.pvs[0].mate === g.pvs[0].mate : null, sameLine: b1.pvs[0] && g.pvs[0] ? b1.pvs[0].pv.join() === g.pvs[0].pv.join() : null };
      }
      // verdict
      let status = 'PASS';
      if (!row.apiOk || !a1.ok || !g.ok) status = 'FAIL';
      else if (!row.sameMove) status = mateOnly ? 'TOLERANCE' : 'GAP';
      else if (row.sameEval === false || row.sameLine === false) status = mateOnly ? 'TOLERANCE' : 'GAP';
      else if (row.pvCount.legacy > row.pvCount.gomo) status = 'GAP';
      if ((row.distLegacy !== undefined && row.distLegacy !== null && row.distLegacy >= 4) && (row.distGomo === null || row.distGomo < 4)) { status = 'GAP'; row.notes.push('distance rule (4) obeyed by legacy only'); }
      if (status === 'GAP' && row.nbest1 && row.nbest1.sameMove && row.nbest1.sameEval !== false && row.nbest1.sameLine !== false && !row.notes.some((n) => /distance/.test(n))) status = 'GAP-nbest';
      if (!/^freestyle-empty|empty$/.test(c.id) && c.state.moves.length + c.state.walls.length > 0 && row.boardUnits !== 1) { status = 'FAIL'; row.notes.push(`expected one BOARD unit, got ${row.boardUnits}`); }
      row.status = status;
      await page.evaluate((id) => window.spike.close(id), g.handle.id);
    } catch (e) { row.status = 'FAIL'; row.notes.push(String(e.message || e).slice(0, 300)); }
    console.log(row.status.padEnd(9), row.id.padEnd(24), `legacy ${row.legacyBest} / gomo ${row.gomoBest}`, `eval=${row.sameEval} line=${row.sameLine} pv=${row.pvCount && row.pvCount.legacy}/${row.pvCount && row.pvCount.gomo} stable=${row.legacyStable}`, row.distLegacy !== undefined ? `dist ${row.distLegacy}/${row.distGomo}` : '', row.nbest1 ? `nbest1:${JSON.stringify(row.nbest1)}` : '', row.notes.join('; '));
    rows.push(row);
  }
  // Review focus 4: unknown command mid-session. Legacy reports an error line; libgomo needs a profile 'fatal' line to desync.
  const focus = {};
  if (!wanted.length) {
    const c = CASES.find((x) => x.id === 'freestyle-one-stone');
    const hl = await page.evaluate(() => window.spike.open({ variant: 'single' }));
    const lr = await page.evaluate(([id]) => window.spike.runLegacy(id, ['START 15', 'FOOBAR'], 3000), [hl.id]);
    focus.legacyErrorLine = lr.lines.find((l) => /^ERROR/.test(l)) || null;
    for (const [name, suffix] of [['plain', ''], ['fatal', FATAL_ERROR]]) {
      const g = await gomoRun(page, { ...c, purpose: 'verify', opts: {} }, 'single', suffix);
      await page.evaluate(([id]) => window.spike.gcall(id, 'sendRaw', 'FOOBAR'), [g.handle.id]);
      await new Promise((r) => setTimeout(r, 300));
      const st = await page.evaluate(([id]) => window.spike.gcall(id, 'state'), [g.handle.id]);
      const ev = await page.evaluate(([id]) => window.spike.handles.get(id).events.map((e) => e.json).slice(-3), [g.handle.id]);
      focus[name] = { state: st.result && st.result.state, lastEvents: ev.map((e) => e.type + (e.text ? ':' + e.text : '')) };
    }
    console.log('focus4', JSON.stringify(focus));
  }
  fs.mkdirSync(`${__dirname}/dist`, { recursive: true });
  fs.writeFileSync(`${__dirname}/dist/live.json`, JSON.stringify({ rows, focus }, null, 1));
  await browser.close(); server.close();
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`\nPASS ${n('PASS')}  GAP-nbest ${n('GAP-nbest')}  GAP ${n('GAP')}  TOLERANCE ${n('TOLERANCE')}  FAIL ${n('FAIL')}  of ${rows.length}`);
}
module.exports = { legacyRun, gomoRun, main };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
