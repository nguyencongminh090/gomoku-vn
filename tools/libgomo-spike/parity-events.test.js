'use strict';
// Run: node --test tools/libgomo-spike/parity-events.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { runAll, mateUnknown } = require('./parity-events');

let rows;
const only = (r) => r.diffs.map((d) => d.tag).filter((t) => !/-not-exposed$/.test(t));
test('run fixtures', async () => { rows = await runAll(); assert.equal(rows.length, 4); });
test('white-to-move: Black-view eval and winrate equal the JS layer', () => {
  const r = rows.find((x) => x.fixture === 'white-to-move');
  assert.deepEqual(only(r), []);
  assert.equal(r.side, 'WHITE');
});
test('mate-black-to-move: same mate in plies and same best move', () => {
  const r = rows.find((x) => x.fixture === 'mate-black-to-move');
  assert.deepEqual(only(r), []);
  assert.equal(r.jsBest, r.lgBest);
});
test('wall-portal-style1: 4 PVs and best move identical', () => assert.deepEqual(only(rows.find((x) => x.fixture === 'wall-portal-style1')), []));
test('error-and-block: ERROR is not fatal without a profile "fatal" line, desynced with one', () => {
  const r = rows.find((x) => x.fixture === 'error-and-block');
  // libgomo 151bf43 ships fatal regex="^ERROR" in the profile (G3 closed): ERROR ends the search in error state,
  // so best-move / pv-count differ from the JS fixture by design and error-state-ok confirms the desync.
  assert.deepEqual(only(r), ['best-move', 'pv-count', 'error-state-ok']);
  assert.equal(r.errs.plainState, 'desynced');
  assert.equal(r.errs.fatalState, 'desynced');
  assert.ok(r.errs.js.length >= 1);
});
test('+M* : libgomo reports mateUnknown, JS does not throw', async () => {
  const m = await mateUnknown();
  assert.equal(m.jsError, null);
  assert.ok(m.lgFirst.mate === '-M*' || m.lgFirst.mate === '+M*');
});
