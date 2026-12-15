'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { readFinal } = require('../server/engine/EngineEvent');
const { replay, line } = require('./accuracy-sequence');

function endpoint(e, limit) {
  const stats = readFinal(e.stats);
  const reached = stats?.reason === 'nodes' && stats.totalNodes >= limit;
  const early = ['mate', 'singular', 'trivial'].includes(stats?.reason);
  if (e.black !== null) assert.ok(Number.isFinite(e.black) && e.black >= 0 && e.black <= 1);
  return { value: reached || early ? e.black : null, reached };
}

function decisions({ moves, rule, budget, runs, board }) {
  const terminal = replay(rule, moves, board);
  const n = moves.length;
  assert.equal(runs.consecutive.length, n);
  assert.equal(runs.split.length, 2 * n - Number(terminal !== null));
  assert.equal(runs.reference.length, n + Number(terminal === null));
  return moves.map((_, i) => {
    function pair(roots, j, limit) {
      const before = endpoint(roots[j], limit);
      const after = j + 1 < roots.length ? endpoint(roots[j + 1], limit)
        : { value: terminal, reached: terminal !== null };
      const loss = before.value === null || after.value === null ? null
        : (i % 2 ? -100 : 100) * (before.value - after.value);
      return { loss, full: loss !== null && before.reached && after.reached };
    }
    return {
      consecutive: pair(runs.consecutive, i, budget),
      split: pair(runs.split, 2 * i, budget / 2),
      reference: pair(runs.reference, i, 4 * budget),
    };
  });
}

// Conditional on the same deeper value r, each missing signed change ranges
// over [-100,100]. Extrema occur at a boundary or an absolute-value kink.
function contrastBounds({ consecutive: { loss: c }, split: { loss: s }, reference: { loss: r } }) {
  const candidates = r === null ? [-100, 0, 100, c, s].filter(v => v !== null) : [r];
  const limits = candidates.map(v => {
    const min = x => x === null ? 0 : Math.abs(x - v);
    const max = x => x === null ? 100 + Math.abs(v) : Math.abs(x - v);
    return [min(s) - max(c), max(s) - min(c)];
  });
  return [Math.min(...limits.map(a => a[0])), Math.max(...limits.map(a => a[1]))];
}

function report(row) {
  const all = decisions(row);
  const methods = ['consecutive', 'split', 'reference'];
  const common = all.filter(d => methods.every(m => d[m].loss !== null));
  const full = common.filter(d => methods.every(m => d[m].full));
  const mean = xs => xs.length ? (xs.reduce((a,b) => a+b, 0) / xs.length).toFixed(2) : '—';
  function difference(group, method) {
    const errors = group.map(d => d[method].loss - d.reference.loss);
    return mean(errors) + '/' + mean(errors.map(Math.abs));
  }
  const coverage = methods.map(m => all.filter(d => d[m].loss !== null).length);
  const estimates = ['consecutive', 'split'];
  const bounds = all.map(contrastBounds);
  console.log(row.variant, row.rule, row.warm ? 'reused' : 'fresh', all.length, coverage.join('/'),
    common.length, full.length,
    ...estimates.map(m => difference(all.filter(d => d[m].loss !== null && d.reference.loss !== null), m)),
    ...[common, full].flatMap(g => estimates.map(m => difference(g,m))),
    mean(common.map(d => contrastBounds(d)[0])),
    [0,1].map(i => mean(bounds.map(b => b[i]))).join('/'));
}

module.exports = { decisions, contrastBounds };
if (require.main === module) {
  const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse);
  const keys = new Set();
  console.log('Variant rule Worker N available(C/S/R) common full own(C S) common(C S) full(C S) signed/absolute pp | paired MAE delta(S-C) | all bounds');
  for (const row of rows) {
    assert.equal(row.build, '3dc459855afc');
    assert.ok(['single', 'multi'].includes(row.variant) && ['standard', 'freestyle'].includes(row.rule));
    assert.equal(typeof row.warm, 'boolean');
    assert.ok([100000, 5000000].includes(row.budget));
    assert.equal(row.budget, rows[0].budget);
    assert.deepEqual(row.moves, rows[0].moves);
    assert.deepEqual(row.moves, line.length === row.moves.length ? line : line.slice(0,6));
    assert.deepEqual([...row.order].sort(), ['consecutive', 'reference', 'split']);
    keys.add([row.variant, row.rule, row.warm].join('/'));
    report(row);
  }
  assert.equal(rows.length, 8);
  assert.equal(keys.size, 8);
}
