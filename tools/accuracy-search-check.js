'use strict';
// Development controls only. Standalone controls use synthetic 15x15 positions, no site or DB.
const assert = require('node:assert/strict');
const { launch } = require('./v2-harness');
const { start } = require('./libgomo-spike/serve');
const { JobFactory } = require('../server/engine/Job');
const { AccuracyPurpose } = require('../server/engine/purposes/AccuracyPurpose');
const { buildAnalysis } = require('../server/engine/purposes/Purpose');
const { readInfo, readFinal } = require('../server/engine/EngineEvent');

const { tactics, prove } = require('./accuracy-tactics');
const tactical = process.argv.includes('--tactics');
const purpose = new AccuracyPurpose();
const budget = process.argv.includes('--fast-nodes') ? 5000000 : 100000;
const quiet = [[7,7],[6,6],[6,7],[8,7],[6,8],[7,6]];
const cases = tactical ? tactics : [
  ['black', quiet, [8,6]],
  ['white', [...quiet, [8,6]], [8,8]],
  ...tactics.filter(([name]) => name === 'miss' || name === 'lost'),
];

async function search(page, variant, winningRule, coords, nodes, workerId = null, { boardSize = 15, walls = [] } = {}) {
  const moves = coords.map(([x,y]) => ({ x,y }));
  const state = { boardSize, winningRule, moves, walls, portals: [] };
  const job = JobFactory.create(purpose, { state, mode: 'nodes', preset: 'fast' });
  job.request.limits.maxNodes = nodes;
  job.request.options.threadCount = variant === 'single' ? 1 : 2;
  const { events, summary, final, coord } = await page.evaluate(async ([variant, request, workerId]) => {
    const id = workerId ?? (await window.spike.open({ variant, gomo: true })).id;
    try {
      const r = await window.spike.runGomo(id, request, 310000);
      if (!r.ok || !r.events.some(e => e.type === 'bestMove')) throw Error('Search failed');
      const summary = r.lines.findLast(line => line.startsWith('MESSAGE Speed ')) ?? null;
      const final = r.lines.findLast(line => line.startsWith('MESSAGE GVN_FINAL '))?.split(' ');
      const coord = r.events.find(e => e.type === 'bestMove').coord;
      return { coord, events: r.events.filter(e => e.type === 'info'), summary, final };
    } finally { if (workerId === null) window.spike.close(id); }
  }, [variant, job.request, workerId]);
  const frames = events.filter(e => e.pvCount).map(e => {
    const c = e.candidates[0];
    const frame = readInfo({ ...e, ...c, pv: c.principalVariation }, boardSize, job.stm);
    assert.ok(frame);
    return frame;
  });
  const result = buildAnalysis(frames, { stm: job.stm });
  const stats = final ? readFinal({ totalNodes: Number(final[2]), timeMs: Number(final[3]), reason: final[4] }) : null;
  if (process.env.ENGINE_BUILD_ID) assert.ok(stats);
  return { coord, summary, stats, black: result.best?.evalBlack.winrate ?? null, lastNodes: result.stats?.totalNodes ?? null };
}

async function main() {
  const { ENGINE_FILES_DIR, ENGINE_BUILD_ID } = process.env;
  if (ENGINE_BUILD_ID) assert.match(ENGINE_BUILD_ID, /^[a-f0-9]{12}$/);
  const { server, port } = await start(0, ENGINE_BUILD_ID ? require('node:path').join(ENGINE_FILES_DIR, ENGINE_BUILD_ID) : undefined);
  let browser;
  try {
    browser = await launch('chromium');
    await Promise.all(['freestyle', 'standard'].map(async rule => {
      const page = await browser.newPage();
      await page.goto('http://127.0.0.1:' + port);
      for (const variant of ['single', 'multi']) {
        // Reuse identical position evaluations across adjacent decisions.
        const cache = new Map();
        const evaluate = (moves, nodes) => {
          const key = JSON.stringify([moves, nodes]);
          if (!cache.has(key)) cache.set(key, search(page, variant, rule, moves, nodes));
          return cache.get(key);
        };
        for (const fixture of cases) {
          const [name, root, played] = fixture;
          const proof = fixture.length === 4 ? prove(rule, fixture) : null;
          const pairs = [];
          // Consecutive reuses the next decision. Split spends half on each side.
          // The reference requests 4x the consecutive budget per position.
          for (const nodes of [budget, budget / 2, budget * 4]) {
            const before = await evaluate(root, nodes);
            const after = await evaluate([...root, played], nodes);
            const loss = before.black == null || after.black == null ? null
              : (before.black - after.black) * (root.length % 2 ? -100 : 100);
            pairs.push({ nodes, before, after, loss });
          }
          console.log(JSON.stringify({ variant, rule, name, proof, pairs }));
        }
      }
    }));
  } finally {
    await browser?.close();
    server.close();
  }
}
module.exports = { search };
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
