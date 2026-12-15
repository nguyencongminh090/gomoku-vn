import { expect, test } from 'vitest';
import { scoreAccuracy } from '../src/accuracy-score';
import type { Reading } from '../src/engine-manager';

function score(values: (number | null)[], change: (rows: Reading[]) => void = () => {}, mode: 'time' | 'nodes' = 'time') {
  const readings: Reading[] = values.map((winrateBlack, ply) => {
    const color = ply % 2 ? 'WHITE' : 'BLACK';
    return { ply, total: values.length, winrateBlack, build: 'test', variant: 'single', reached: true,
      evidence: { color, actor: color, choices: 100 - ply, terminal: null, rule: 'standard' },
      stats: { totalNodes: 5000000, timeMs: 5000, reason: mode } };
  });
  change(readings);
  return scoreAccuracy({ readings, mode, preset: 'fast' });
}

test('same mover perspective, gains capped and unrounded changes aggregated before display', () => {
  const s = score([.62, .42, .62, .72, .8]);
  expect(s.moves.map(m => m.score)).toEqual([80, 80, 100, 92, null]);
  expect(s.moves[2]?.delta).toBeCloseTo(-10);
  expect(s.players.BLACK).toMatchObject({ mean: 90, assessed: 2, eligible: 3, low: 60, high: 93.4 });
  expect(score([.625678, .42]).moves[0]?.score).toBeCloseTo(79.4322);
  expect(score([1, 0]).moves[0]?.score).toBe(0);
});

test.each(['external', 'other', 'nodes', 'deadline', 'cancelled'])('invalid %s despite reached breaks both pairs', reason => {
  const s = score([0, .3, 1], rows => { rows[1]!.stats!.reason = reason; });
  expect(s.moves.map(m => m.score)).toEqual([null, null, null]);
  expect(s.players.WHITE).toMatchObject({ mean: null, low: 0, high: 100 });
});
test.each(['mate', 'singular', 'trivial', 'managed', 'time'])('valid short %s, proven loss stays eligible', reason => {
  const s = score([0, 0], rows => { rows[0]!.stats = { reason, totalNodes: 0, timeMs: 0 }; });
  expect(s.moves[0]).toMatchObject({ score: 100, early: true });
});
test('node cap and watchdog, legacy, invalid PV and missing final counters', () => {
  for (const change of [
    (r: Reading) => { r.stats!.totalNodes--; }, (r: Reading) => { r.stats!.timeMs = -1; },
    (r: Reading) => { r.stats!.reason = 'time'; }, (r: Reading) => { r.stats = null; },
    (r: Reading) => { r.winrateBlack = 1.1; }, (r: Reading) => { delete r.evidence; },
    (r: Reading) => { r.build = 'other'; },
  ]) expect(score([.5, .6], rows => change(rows[1]!), 'nodes').moves[0]?.score).toBeNull();
});
test('forced choice supplies continuity, ambiguous actor excluded, playable successor missing', () => {
  const s = score([.5, .4, .3, .2], rows => {
    rows[0]!.evidence!.actor = null;
    rows[1]!.evidence!.choices = 1;
  });
  expect(s.moves.map(m => m.score)).toEqual([90, null, 90, null]);
  expect(s.ambiguous).toBe(1);
  expect(s.players.BLACK.eligible).toBe(1);
  expect(s.players.WHITE.eligible).toBe(1);
  expect(s.moves[3]?.gaps).toEqual(['successor']);
});
test('wall opening stays in coverage and verified terminal needs no additional root', () => {
  const s = score([null, .8, .4], rows => {
    rows[0]!.evidence!.skipped = true;
    rows[2]!.evidence!.terminal = 1;
  });
  expect(s.moves[0]?.gaps).toEqual(['wall']);
  expect(s.players.BLACK).toMatchObject({ eligible: 2, assessed: 1, mean: 100 });
});

test('both missing endpoints are reported and neither player gets a fabricated mean', () => {
  const s = score([.1], rows => { rows[0]!.stats!.reason = 'external'; });
  expect(s.moves[0]?.gaps).toEqual(['external', 'successor']);
  expect(s.players.BLACK).toMatchObject({ eligible: 1, assessed: 0, mean: null, low: 0, high: 100 });
  expect(s.players.WHITE).toMatchObject({ eligible: 0, mean: null, low: null, high: null });
});

test.each([3, 5])('v2 personal scores start after %i stones, preserving color diagnostics', boundary => {
  const s = score([.5,.38,.58,.51,.55,.5,.4], rows => {
    rows.slice(0, boundary).forEach((r, i) => {
      r.evidence!.actor = i < 3 ? 'WHITE' : 'BLACK';
      r.evidence!.beforeAssignment = true;
    });
  });
  expect(s.moves[0]).toMatchObject({ actor: 'WHITE', color: 'BLACK', score: 88, personal: false });
  expect(s.moves[boundary]).toMatchObject({ actor: 'WHITE', personal: true });
  expect(s.ambiguous).toBe(0);
  expect(s.players.WHITE).toMatchObject(boundary === 3
    ? { assessed: 2, eligible: 2, mean: 98 } : { assessed: 1, eligible: 1, mean: 100 });
  expect(s.players.BLACK).toEqual(boundary === 3
    ? { assessed: 1, eligible: 2, mean: 95, low: 47.5, high: 97.5 }
    : { assessed: 0, eligible: 1, mean: null, low: 0, high: 100 });
});

test('v1 retains its original grouping, v2 ending at assignment has no personal bounds', () => {
  const readings: Reading[] = [];
  score([.5,.38,.58], rows => {
    rows.forEach(r => { r.evidence!.beforeAssignment = true; });
    readings.push(...rows);
  });
  const run = (version: string) => scoreAccuracy({ version, readings, preset: 'fast', mode: 'time' });
  expect(run('accuracy-v1').players.BLACK).toMatchObject({ assessed: 1, eligible: 2, mean: 88 });
  for (const seat of Object.values(run('accuracy-v2').players)) {
    expect(seat).toEqual({ assessed: 0, eligible: 0, mean: null, low: null, high: null });
  }
});
