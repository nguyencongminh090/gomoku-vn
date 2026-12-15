'use strict';
const { sequence, line } = require('../../tools/accuracy-sequence');
const { decisions } = require('../../tools/accuracy-sequence-report');

const { studyOptions, pilotGames, runBatch } = require('../../tools/accuracy-19');

test.each([
  [[], 10000, 5000, 40000],
  [['--nodes', '10000'], 10000, 5000, 40000],
  [['--nodes', '100000'], 100000, 50000, 400000],
  [['--pilot', '--nodes', '500000'], 500000, 250000, 2000000],
  [['--nodes', '5000000'], 5000000, 2500000, 20000000],
])('19x19 requests for %j', async (args, budget, split, reference) => {
  const options = studyOptions(['backup', 'multi-wall', ...args]);
  expect(options).toEqual({ dir: 'backup', groupName: 'multi-wall', budget, pilot: args.includes('--pilot') });
  const { calls } = await fixture(line.slice(0, 1), options.budget);
  expect(calls).toEqual({
    consecutive: [[0, budget]], split: [[0, split], [1, split]], reference: [[0, reference], [1, reference]]
  });
});

test.each(['', '0', '-1', '1e5', '100000.0', '100000x', '50000', '10000000'])(
  'rejects invalid 19x19 budget %j', value => {
    expect(() => studyOptions(['--nodes', value])).toThrow();
  });

test('rejects missing, repeated and unknown study options before launching Chromium', () => {
  expect(() => studyOptions(['--nodes'])).toThrow();
  expect(() => studyOptions(['--nodes=10000', '--nodes=100000'])).toThrow();
  expect(() => studyOptions(['--node=100000'])).toThrow();
  expect(() => studyOptions(['backup', 'single'])).toThrow();
  expect(() => studyOptions(['backup', 'single-wall', '100000'])).toThrow();
});

test('pilot samples across lengths with stable ties and protects full-run budgets', () => {
  const games = [8,1,2,2,4,5,7,6].map(length => ({ moves: { length } }));
  expect(pilotGames(games)).toEqual([games[2], games[4], games[7], games[0]]);
  expect(pilotGames(games)[0]).toBe(games[2]);
  expect(() => studyOptions(['--nodes=500000'])).toThrow();
  expect(() => studyOptions(['--pilot', '--nodes=5000000'])).toThrow();
});

test('parallel pilot processes each game once and keeps reports in layout and sample order', async () => {
  const game = length => ({ moves: { length } });
  const pages = new Set();
  let peak = 0;
  const seen = [];
  const reports = [];
  await runBatch([
    { layout: 'plain', games: [game(1), game(4)] },
    { layout: 'wall', games: [game(2), game(3)] },
  ], [0, 1], async (page, g) => {
    expect(pages.has(page)).toBe(false);
    pages.add(page);
    seen.push(g.moves.length);
    await Promise.resolve();
    peak = Math.max(peak, pages.size);
    pages.delete(page);
    return g.moves.length;
  }, (layout, results) => reports.push([layout, results]));
  expect(peak).toBe(2);
  expect(seen).toEqual([4, 3, 2, 1]);
  expect(reports.sort()).toEqual([['plain', [1, 4]], ['wall', [2, 3]]]);
});

async function fixture(moves, budget = 100000) {
  const calls = { consecutive: [], split: [], reference: [] };
  const row = await sequence('single', 'freestyle', moves, budget, true, (method, prefix, nodes) => {
    calls[method].push([prefix.length, nodes]);
    return { black: prefix.length % 2 ? 0.75 : 0.5, stats: { totalNodes: nodes, timeMs: 1, reason: 'nodes' } };
  });
  return { row, calls };
}

test('resignation keeps the last decision in coverage without charging another consecutive search', async () => {
  const { row, calls } = await fixture(line.slice(0, 3));
  expect(calls.consecutive).toEqual([0,1,2].map(i => [i,100000]));
  expect(calls.split).toEqual([0,1,1,2,2,3].map(i => [i,50000]));
  expect(calls.reference).toEqual([0,1,2,3].map(i => [i,400000]));
  const results = decisions(row);
  expect(results.map(d => d.consecutive.loss)).toEqual([-25,-25,null]);
  expect(results[2].split.loss).toBe(-25);
  expect(results[2].reference.loss).toBe(-25);
  row.runs.consecutive.push(row.runs.reference[3]);
  expect(() => decisions(row)).toThrow();
});

test('board win uses the rule endpoint for all methods and rejects continuation', async () => {
  const { row, calls } = await fixture(line);
  expect(calls.split).toHaveLength(17);
  expect(calls.reference).toHaveLength(9);
  for (const pair of Object.values(decisions(row).at(-1))) expect(pair).toEqual({ loss: -50, full: true });
  await expect(fixture([...line,[0,0]])).rejects.toThrow();
});

test.each(['mate','singular','trivial','external','time','managed','other','nodes',null])(
  'shared short root affects both neighboring decisions (%s)', async reason => {
    const { row } = await fixture(line.slice(0, 3));
    row.runs.consecutive[1].stats = reason && { reason, totalNodes: 99999, timeMs: 3 };
    const loss = ['mate','singular','trivial'].includes(reason) ? -25 : null;
    for (const d of decisions(row).slice(0,2)) expect(d.consecutive).toEqual({ loss, full: false });
  });

test('missing winrate stays unavailable even at the node limit and split estimates stay independent', async () => {
  const { row } = await fixture(line.slice(0, 3));
  row.runs.split[1].black = null;
  const results = decisions(row);
  expect(results[0].split).toEqual({ loss: null, full: false });
  expect(results[1].split).toEqual({ loss: -25, full: true });
});

test.each([
  [10, 10, null, [0,0]],
  [-30, 10, null, [-40,40]],
  [null, 20, -10, [-80,30]],
  [null, null, null, [-200,200]],
  [20, 10, 0, [-10,-10]],
])('paired bounds use one shared reference for %s, %s, %s', (c,s,r,expected) => {
  const { contrastBounds } = require('../../tools/accuracy-sequence-report');
  expect(contrastBounds({ consecutive: { loss: c }, split: { loss: s }, reference: { loss: r } })).toEqual(expected);
});

describe('19×19 Freestyle development sequences', () => {
  const { replay } = require('../../tools/accuracy-sequence');
  const { legal } = require('../../tools/accuracy-19');
  const board = { boardSize: 19, walls: [{ x: 18, y: 18 }] };
  const moves = [[17,17],[18,0],[13,17]];

  test('reconstructs the corner zone and keeps the skipped first move in coverage', async () => {
    const calls = [];
    const row = await sequence('single', 'freestyle', moves, 10000, true, (method, prefix, nodes) => {
      calls.push(prefix.length);
      return { black: 0.5, stats: { reason: 'nodes', totalNodes: nodes, timeMs: 1 } };
    }, board);
    expect(calls.sort()).toEqual([1,1,1,1,2,2,2,2,3,3]);
    const d = decisions(row);
    for (const pair of Object.values(d[0])) expect(pair).toEqual({ loss: null, full: false });
    expect(d[1].consecutive.full).toBe(true);
    expect(d[2].consecutive.loss).toBeNull();
    expect(d[2].split.full).toBe(true);
  });

  test.each([
    [[16,16]], [[18,18]], [[19,17]], [...moves.slice(0,2),[14,17]],
  ].map(history => [history]))('rejects illegal opening %j', history => {
    expect(() => replay('freestyle', history, board)).toThrow();
  });

  test('checks bounds, walls, occupied cells and Black distance only at ply three', () => {
    expect(legal({ x:17,y:17 }, [], board)).toBe(true);
    expect(legal({ x:16,y:16 }, [], board)).toBe(false);
    const prefix = moves.slice(0,2);
    for (const [x,y] of [[19,0],[18,18],[18,0],[14,17]]) {
      expect(legal({ x,y }, prefix, board)).toBe(false);
    }
    expect(legal({ x:13,y:17 }, prefix, board)).toBe(true);
    expect(legal({ x:14,y:17 }, moves, board)).toBe(true);
    expect(legal({ x:14,y:17 }, prefix, { boardSize: 19, walls: [] })).toBe(true);
  });
});
