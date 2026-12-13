'use strict';
// App-side mapping a P4 gomoku-vn would own: (EngineGameState + purpose input) -> libgomo calls.
// Everything here reuses the P3 Purpose objects for config values so the comparison tests the
// transport/profile, not a second copy of the difficulty table.
const path = require('path');
const { defaultRegistry } = require(path.join(__dirname, 'vendor/legacy/server/engine/purposes'));
const { JobFactory } = require(path.join(__dirname, 'vendor/legacy/server/engine/Job'));
const { hasWalls } = require(path.join(__dirname, 'vendor/legacy/server/engine/RuleMapper'));
const WALL_DIST = 4; // RuleMapper WALL_SECOND_MOVE_DISTANCE

const P = defaultRegistry();

function jsJob(c) {
  return JobFactory.create(P.get(c.purpose), { state: c.state, ...c.opts }, { blocked: c.blocked });
}

function libgomoCall(c) {
  const purpose = P.get(c.purpose);
  const ctx = { ...c.opts, state: c.state, blocked: c.blocked || [] };
  const cfg = purpose.config(ctx);
  const search = purpose.search(ctx);
  const s = c.state;
  const rules = s.winningRule === 'caro'
    ? { board: 'freestyle', opening: 'free', extensions: { variant: 'caro' } }
    : { board: s.winningRule, opening: 'free' };
  const options = { strength: cfg.STRENGTH, style: cfg.STYLE, showDetail: cfg.SHOW_DETAIL, timeoutMatch: 0 };
  if (cfg.STYLE_MARGIN !== undefined) options.styleMargin = cfg.STYLE_MARGIN; // profile option added in libgomo 5961564 (G3)
  if (c.blocked && c.blocked.length) options.rootExclusions = { type: 'coords', value: c.blocked };
  const position = { width: s.boardSize, height: s.boardSize, moves: s.moves.map((m) => ({ x: m.x, y: m.y })) };
  const layout = {};
  if (s.walls.length) layout.blocked = s.walls;
  if (s.portals.length) layout.portals = s.portals.map((p) => [p.a, p.b]);
  if (s.torus) layout.torus = true;
  if (Object.keys(layout).length) position.layout = layout;
  const limits = {};
  if (cfg.MAX_NODE) limits.maxNodes = cfg.MAX_NODE;
  // libgomo 151bf43: multiPv replaces YXNBEST n; minSecondMoveDistance replaces YXPLAYSELF/YXOPPDIST (#643 G1/G2).
  // Same rule as RuleMapper.searchCommand: only constrained purposes, walls, 1 or 2 stones.
  const n = s.moves.length;
  if (search.constrained && hasWalls(s) && (n === 1 || n === 2)) limits.minSecondMoveDistance = WALL_DIST;
  else limits.multiPv = search.nbest;
  return { rules, options, position, limits, nbest: search.nbest, deadlineMs: search.deadlineMs, cfg };
}

module.exports = { jsJob, libgomoCall, P };
