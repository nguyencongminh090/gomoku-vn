'use strict';
const { GameEngine } = require('../managers/GameEngine');
const { CASES } = require('../../tools/libgomo-spike/cases');
const { JobFactory, stateFromGame } = require('../engine/Job');
const { defaultRegistry } = require('../engine/purposes');

const base = (o = {}) => ({ boardSize: 15, winningRule: 'freestyle', walls: [], portals: [], torus: false, firstMoveZones: [], moves: [], ...o });
const P = defaultRegistry();
const job = (purpose, state, extra = {}, blocked) => JobFactory.create(P.get(purpose), { state, ...extra }, { blocked });

describe('libgomo job requests', () => {
  test.each(CASES)('$id', ({ state, purpose, opts, blocked }) => {
    const { request, deadlineMs } = job(purpose, state, opts, blocked);
    const { rules, position, limits, options } = request;
    expect(rules).toEqual(state.winningRule === 'caro'
      ? { board: 'freestyle', opening: 'free', extensions: { variant: 'caro' } }
      : { board: state.winningRule, opening: 'free' });
    expect(position.moves).toEqual(state.moves);
    expect(position.layout?.blocked || []).toEqual(state.walls);
    expect(position.layout?.portals || []).toEqual(state.portals.map(({ a, b }) => [a, b]));
    expect(!!position.layout?.torus).toBe(state.torus);
    expect(options.rootExclusions?.value).toEqual(blocked);
    expect(limits.turnTimeMs).toBe(deadlineMs);
    expect(limits.maxNodes).toBe(opts.maxNode || ({ analysis: 100000, hint: 50000, verify: 2000000,
      opponent: { easy: 500, normal: 5000, hard: 50000 }[opts.difficulty] })[purpose]);
    if (state.walls.length && ['opponent', 'hint'].includes(purpose) && [1, 2].includes(state.moves.length)) {
      expect(limits.minSecondMoveDistance).toBe(4);
      expect(limits.multiPv).toBeUndefined();
    } else expect(limits.multiPv).toBe(purpose === 'analysis' ? 3 : 1);
  });

  test('style and margin only apply at full strength on special boards', () => {
    const state = base({ walls: [{ x: 0, y: 0 }] });
    const opts = { difficulty: 'hard', style: 2, styleMargin: 85 };
    expect(job('opponent', state, opts).request.options).toMatchObject({ style: 2, styleMargin: 85, strength: 100 });
    expect(job('opponent', state, { ...opts, difficulty: 'easy' }).request.options.style).toBe(0);
    expect(job('opponent', base(), opts).request.options.style).toBe(0);
    expect(job('analysis', state, opts).request.options).toMatchObject({ showDetail: 2, style: 0 });
  });

  test('unsupported rule / bad state throw codes', () => {
    expect(() => job('analysis', base({ winningRule: 'renju' }))).toThrow(/ENGINE_RULE_UNSUPPORTED/);
    expect(() => job('analysis', base({ boardSize: 40 }))).toThrow(/ENGINE_BAD_STATE/);
    expect(() => job('analysis', base({ moves: [{ x: 99, y: 0 }] }))).toThrow(/ENGINE_BAD_STATE/);
  });
  test('job key is stable for equal requests and changes with the position', () => {
    const a = job('analysis', base({ moves: [{ x: 7, y: 7 }] })); const b = job('analysis', base({ moves: [{ x: 7, y: 7 }] }));
    expect(a.key).toBe(b.key); expect(a.id).not.toBe(b.id);
    expect(job('analysis', base({ moves: [{ x: 7, y: 8 }] })).key).not.toBe(a.key);
  });
  test('hint refuses rated games', () => {
    expect(() => job('hint', base(), { rated: true })).toThrow(/ENGINE_HINT_FORBIDDEN/);
  });
  test('stateFromGame mirrors a real GameEngine', () => {
    const g = new GameEngine({ roomId: 'r', boardSize: 15, players: [{ userId: 'a', color: 'BLACK' }, { userId: 'b', color: 'WHITE' }], winningRule: 'caro' });
    g.makeMove('a', 7, 7);
    expect(stateFromGame(g)).toMatchObject({ winningRule: 'caro', boardSize: 15, moves: [{ x: 7, y: 7 }] });
  });
});

test.each([['fast', 5000, 5000000], ['medium', 30000, 10000000], ['high', 60000, 50000000]])(
  'Accuracy %s uses separate time and node budgets', (preset, time, nodes) => {
    const job = mode => JobFactory.create(defaultRegistry().get('accuracy'), { state: { boardSize: 15 }, mode, preset });
    expect(job('time').request.limits.turnTimeMs).toBe(time);
    expect(job('time').request.limits.maxNodes).toBeUndefined();
    expect(job('nodes').request.limits.maxNodes).toBe(nodes);
    expect(job('nodes').deadlineMs).toBe(300000);
    expect(() => job('both')).toThrow();
  });

test.each([1, 2, 3])('Accuracy applies wall distance through the third placement at ply %i', ply => {
  const moves = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 5, y: 4 }].slice(0, ply);
  for (const walls of [[], [{ x: 0, y: 0 }]]) {
    const { limits } = job('accuracy', base({ moves, walls }), { mode: 'time', preset: 'fast' }).request;
    expect(limits.minSecondMoveDistance).toBe(walls.length && ply <= 2 ? 4 : undefined);
  }
});

describe('Accuracy final counters', () => {
  const { readFinal } = require('../engine/EngineEvent');
  const parse = (mode, stats) => P.get('accuracy').parse([
    { kind: 'pv', index: 0, numpv: 1, totalNodes: 0, timeMs: 0 },
    { kind: 'move', finalStats: readFinal(stats) },
  ], { mode, preset: 'fast' });

  test.each([undefined, { reason: 'nodes', totalNodes: -1, timeMs: 1 },
    { reason: 'bogus', totalNodes: 5000000, timeMs: 1 },
    { reason: 'nodes', totalNodes: 5000000, timeMs: Infinity }])('never falls back to PV for %j', stats => {
    expect(parse('nodes', stats)).toMatchObject({ stats: null, reached: false });
  });
  test.each([
    ['nodes', 'nodes', 5000090, 8000, true], ['nodes', 'nodes', 4999999, 8000, false],
    ['time', 'time', 400, 5000, true], ['time', 'managed', 400, 4800, false],
    ['time', 'external', 400, 5001, false], ['time', 'trivial', 0, 0, false],
    ['nodes', 'mate', 246, 1, false], ['nodes', 'singular', 100, 1, false],
  ])('%s stopped by %s at %i nodes after %i ms', (mode, reason, totalNodes, timeMs, reached) => {
    const stats = { reason, totalNodes, timeMs };
    expect(parse(mode, { ...stats, extra: true })).toMatchObject({ stats, reached });
  });
  test('rejects final counts below the numeric PV', () => {
    const result = P.get('accuracy').parse([
      { kind: 'pv', index: 0, numpv: 1, totalNodes: 10, timeMs: 50 },
      { kind: 'move', finalStats: { reason: 'managed', totalNodes: 9, timeMs: 5000 } },
    ], { mode: 'time', preset: 'fast' });
    expect(result).toMatchObject({ stats: null, reached: false });
  });
  test.each(['time', 'managed', 'external'])('node watchdog (%s) interrupts the run', reason => {
    expect(() => parse('nodes', { reason, totalNodes: 1000, timeMs: 299990 })).toThrow(/ENGINE_TIMEOUT/);
  });
});

test('Swap2 gives identical replay inputs for different opening actors', () => {
  function replay(placeTwo) {
    const g = new GameEngine({ roomId: 'r', boardSize: 15, winningRule: 'freestyle', ruleSwap2: true,
      players: [{ userId: 'a' }, { userId: 'b' }] });
    for (let x = 5; x <= 7; x++) expect(g.placeOpeningStone('a', x, 7).ok).toBe(true);
    if (placeTwo) {
      expect(g.swap2Choice('b', 'place').ok).toBe(true);
      for (let x = 8; x <= 9; x++) expect(g.placeOpeningStone('b', x, 7).ok).toBe(true);
      expect(g.swap2Choice('a', 'black').ok).toBe(true);
    } else {
      expect(g.swap2Choice('b', 'white').ok).toBe(true);
      expect(g.makeMove('b', 8, 7).error).toBeUndefined();
      expect(g.makeMove('a', 9, 7).error).toBeUndefined();
    }
    return { seats: g.players.map(p => p.color), moves: g.moveHistory.map(({ x,y,color }) => ({ x,y,color })) };
  }
  // B places stone five in the extended opening. A places it in ordinary play.
  expect(replay(true)).toEqual(replay(false));
});
