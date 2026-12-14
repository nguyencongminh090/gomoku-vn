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
