'use strict';
// Descriptive Fast Nodes controls. A deeper request is a comparator, never a proof.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { prove, tactics } = require('./accuracy-tactics');

const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse);
const groups = new Map();
for (const variant of ['single', 'multi']) for (const rule of ['freestyle', 'standard']) {
  const group = rows.filter(r => r.variant === variant && r.rule === rule);
  assert.deepEqual(group.map(r => r.name).sort(), ['black', 'lost', 'miss', 'white']);
  groups.set(variant + '/' + rule, group);
}
assert.equal(rows.length, 16);
for (const { pairs, name, proof, rule } of rows) {
  assert.deepEqual(pairs.map(p => p.nodes), [5000000, 2500000, 20000000]);
  const fixture = tactics.find(t => t[0] === name);
  assert.deepEqual(proof, fixture ? prove(rule, fixture) : null);
  for (const { before, after, nodes, loss } of pairs) {
    for (const endpoint of [before, after]) {
      const stats = endpoint.stats;
      if (stats?.reason === 'nodes') assert.ok(stats.totalNodes >= nodes);
      if (endpoint.black !== null) assert.ok(Number.isFinite(endpoint.black) && endpoint.black >= 0 && endpoint.black <= 1);
    }
    const sign = name === 'white' || name === 'lost' ? -100 : 100;
    const expected = before.black == null || after.black == null ? null : sign * (before.black - after.black);
    assert.ok(loss === expected);
    if (proof) assert.equal(loss, proof.expected);
  }
}
const mean = values => values.length ? (values.reduce((a,b) => a+b, 0) / values.length).toFixed(2) : '—';
const complete = r => r.pairs.every(p => [p.before, p.after].every(e => e.stats?.reason === 'nodes'));
function report(label, group) {
  const paired = group.filter(r => r.pairs.every(p => Number.isFinite(p.loss)));
  const full = paired.filter(complete);
  const metrics = [0, 1].map(i => {
    const delta = paired.map(r => r.pairs[i].loss - r.pairs[2].loss);
    return mean(delta) + ' / ' + mean(delta.map(Math.abs));
  });
  console.log(label, group.length, paired.length, full.length, group.filter(r => !r.proof).length, ...metrics);
}
console.log('Group | total | paired | all budgets reached | unproven | consecutive signed / absolute | split signed / absolute');
for (const [label, group] of groups) report(label, group);
report('All', rows);
report('Excluding proven losses', rows.filter(r => r.proof?.best !== 0));
report('Unproven', rows.filter(r => !r.proof));
report('All budgets reached', rows.filter(complete));
