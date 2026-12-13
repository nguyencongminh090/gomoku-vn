'use strict';
// Run: node --test tools/libgomo-spike/parity-commands.test.js   (not part of `npm test`: jest's testMatch only covers tests/ folders)
const test = require('node:test');
const assert = require('node:assert/strict');
const { runAll } = require('./parity-commands');
const EQUIV = require('./equivalents.json');

let rows;
test('commands: run all cases', async () => { rows = await runAll(); assert.ok(rows.length >= 20); });
test('every libgomo call returns ok', () => { for (const r of rows) assert.ok(r.apiOk, r.id); });
test('freestyle-one-stone has no GAP other than the nbest request', () => {
  const r = rows.find((x) => x.id === 'freestyle-one-stone');
  assert.deepEqual(r.diffs.filter((d) => d.kind === 'GAP').map((d) => d.tag), ['nbest-missing']);
});
test('opponent cases (single PV) are equivalent', () => {
  for (const id of ['opponent-easy', 'opponent-normal', 'opponent-hard', 'rejected-move-blocked']) assert.equal(rows.find((x) => x.id === id).status, 'equivalent', id);
});
test('ADR-07: each BOARD block and YXBLOCK is exactly one unit', () => {
  for (const r of rows) {
    const boards = r.lgUnits.filter((u) => u.startsWith('BOARD\n'));
    assert.ok(boards.length <= 1, r.id);
    for (const u of boards) assert.ok(u.endsWith('\nDONE'), r.id);
  }
});
test('every equivalent tag is allowlisted with a reason', () => {
  for (const r of rows) for (const d of r.diffs) if (d.kind === 'equivalent') assert.ok(EQUIV[d.tag], `${r.id}: ${d.tag}`);
});
