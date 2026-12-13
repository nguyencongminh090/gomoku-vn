'use strict';
// Shared case matrix for the P3 spike. States are EngineGameState objects exactly as the product's
// RuleMapper.stateFromGame produces them (see server/tests/engine-rulemapper.test.js).
const base = (o = {}) => ({ boardSize: 15, winningRule: 'freestyle', walls: [], portals: [], torus: false, firstMoveZones: [], moves: [], ...o });
const mv = (...xy) => xy.map(([x, y]) => ({ x, y }));
const W = [{ x: 5, y: 5 }];
const PORTAL = [{ a: { x: 2, y: 2 }, b: { x: 12, y: 12 } }];

// purpose: opponent | analysis | hint | verify. opts = purpose input (difficulty, nbest, maxNode, style...). blocked = rejected-move cells.
const CASES = [
  { id: 'freestyle-empty', state: base(), purpose: 'analysis', opts: {} },
  { id: 'standard-empty', state: base({ winningRule: 'standard' }), purpose: 'analysis', opts: {} },
  { id: 'caro-empty', state: base({ winningRule: 'caro' }), purpose: 'analysis', opts: {} },
  { id: 'freestyle-one-stone', state: base({ moves: mv([7, 7]) }), purpose: 'analysis', opts: {} },
  { id: 'white-to-move', state: base({ moves: mv([7, 7]) }), purpose: 'analysis', opts: { nbest: 3 } },
  { id: 'mate-black-to-move', state: base({ moves: mv([7, 7], [8, 8], [7, 8], [9, 9], [7, 9], [10, 10]) }), purpose: 'verify', opts: {} },
  { id: 'wall-one', state: base({ walls: W, moves: mv([7, 7], [8, 8]) }), purpose: 'analysis', opts: {} },
  { id: 'wall-portal', state: base({ walls: W, portals: PORTAL, moves: mv([7, 7], [8, 8]) }), purpose: 'analysis', opts: {} },
  { id: 'torus', state: base({ torus: true, moves: mv([7, 7], [8, 8]) }), purpose: 'analysis', opts: {} },
  { id: 'wall-portal-torus', state: base({ walls: W, portals: PORTAL, torus: true, moves: mv([7, 7], [8, 8]) }), purpose: 'analysis', opts: {} },
  { id: 'caro-walls', state: base({ winningRule: 'caro', walls: W, moves: mv([7, 7], [8, 8]) }), purpose: 'analysis', opts: {} },
  { id: 'wall-second-move-n1', state: base({ walls: W, moves: mv([7, 7]) }), purpose: 'opponent', opts: { difficulty: 'hard' } },
  { id: 'wall-second-move-n2', state: base({ walls: W, moves: mv([7, 7], [3, 3]) }), purpose: 'opponent', opts: { difficulty: 'hard' } },
  { id: 'wall-hint-n1', state: base({ walls: W, moves: mv([7, 7]) }), purpose: 'hint', opts: {} },
  { id: 'wall-first-move-zone', state: base({ walls: W, firstMoveZones: mv([4, 5], [4, 6]) }), purpose: 'opponent', opts: { difficulty: 'normal' } },
  { id: 'rejected-move-blocked', state: base({ moves: mv([7, 7]) }), purpose: 'opponent', opts: { difficulty: 'normal' }, blocked: mv([8, 8]) },
  { id: 'opponent-easy', state: base({ moves: mv([7, 7]) }), purpose: 'opponent', opts: { difficulty: 'easy' } },
  { id: 'opponent-normal', state: base({ moves: mv([7, 7]) }), purpose: 'opponent', opts: { difficulty: 'normal' } },
  { id: 'opponent-hard', state: base({ moves: mv([7, 7]) }), purpose: 'opponent', opts: { difficulty: 'hard' } },
  { id: 'opponent-style-wall', state: base({ walls: W, moves: mv([7, 7], [3, 3], [9, 9]) }), purpose: 'opponent', opts: { difficulty: 'hard', style: 2 } },
  { id: 'analysis-nbest3', state: base({ moves: mv([7, 7], [8, 8], [7, 8]) }), purpose: 'analysis', opts: { nbest: 3 } },
  { id: 'analysis-maxnode', state: base({ moves: mv([7, 7], [8, 8]) }), purpose: 'analysis', opts: { maxNode: 20000 } },
];

module.exports = { CASES, base };
