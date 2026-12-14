'use strict';
const crypto = require('crypto');
const { RULE_IDS, WALL_SECOND_MOVE_DISTANCE, ERR, EngineError } = require('./constants');

const isInt = Number.isInteger;

/** game: GameEngine → EngineGameState. Moves in play order (mover alternates BLACK first). */
function stateFromGame(game) {
  return {
    boardSize: game.boardSize,
    winningRule: game.settings && game.settings.winningRule,
    walls: game.walls || [],
    portals: game.portals || [],
    torus: false,
    firstMoveZones: game.firstMoveZones || [],
    moves: (game.moveHistory || []).map((m) => ({ x: m.x, y: m.y })),
  };
}

function validateState(s, blocked = []) {
  const bad = (d) => { throw new EngineError(ERR.BAD_STATE, d); };
  if (!s || !isInt(s.boardSize) || s.boardSize < 5 || s.boardSize > 22) bad('boardSize');
  const n = s.boardSize;
  const inb = (c) => c && isInt(c.x) && isInt(c.y) && c.x >= 0 && c.y >= 0 && c.x < n && c.y < n;
  if (!Object.hasOwn(RULE_IDS, s.winningRule || 'freestyle')) throw new EngineError(ERR.RULE_UNSUPPORTED, String(s.winningRule));
  for (const c of blocked) if (!inb(c)) bad('blocked');
  for (const w of s.walls || []) if (!inb(w)) bad('wall');
  for (const p of s.portals || []) if (!p || !inb(p.a) || !inb(p.b)) bad('portal');
  for (const z of s.firstMoveZones || []) if (!inb(z)) bad('zone');
  for (const m of s.moves || []) if (!inb(m)) bad('move');
}

const hasSpecialBoard = (s) => (s.walls || []).length > 0 || (s.portals || []).length > 0 || !!s.torus;
const hasWalls = (s) => (s.walls || []).length > 0;

/** True when the next move is the game's first on a wall board (must lie in firstMoveZones). */
function isZoneFirstMove(s) {
  return hasWalls(s) && (s.moves || []).length === 0 && (s.firstMoveZones || []).length > 0;
}

class Job {
  constructor({ purpose, request, stm, ctx, deadlineMs }) {
    this.id = crypto.randomUUID();
    this.purpose = purpose;
    this.request = request;
    this.stm = stm;
    this.ctx = ctx;
    this.deadlineMs = deadlineMs;
    this.key = crypto.createHash('sha1').update(JSON.stringify(request)).digest('hex');
  }
}

const cell = ({ x, y }) => ({ x, y });

const JobFactory = {
  create(purpose, input, { blocked = [] } = {}) {
    const state = input && input.state;
    validateState(state, blocked);
    const ctx = { ...input, blocked };
    purpose.authorize(ctx);
    const cfg = purpose.config(ctx);
    const { nbest, deadlineMs, constrained } = purpose.search(ctx);
    const rules = state.winningRule === 'caro'
      ? { board: 'freestyle', opening: 'free', extensions: { variant: 'caro' } }
      : { board: state.winningRule || 'freestyle', opening: 'free' };
    const options = { strength: cfg.STRENGTH, style: cfg.STYLE, showDetail: cfg.SHOW_DETAIL, timeoutMatch: 0 };
    if (cfg.STYLE_MARGIN !== undefined) options.styleMargin = cfg.STYLE_MARGIN;
    if (blocked.length) options.rootExclusions = { type: 'coords', value: blocked.map(cell) };
    const position = { width: state.boardSize, height: state.boardSize, moves: (state.moves || []).map(cell) };
    const layout = {};
    if (hasWalls(state)) layout.blocked = state.walls.map(cell);
    if (state.portals?.length) layout.portals = state.portals.map(({ a, b }) => [cell(a), cell(b)]);
    if (state.torus) layout.torus = true;
    if (hasSpecialBoard(state)) position.layout = layout;
    const n = position.moves.length;
    const limits = { maxNodes: cfg.MAX_NODE, turnTimeMs: deadlineMs };
    if (constrained && hasWalls(state) && (n === 1 || n === 2)) limits.minSecondMoveDistance = WALL_SECOND_MOVE_DISTANCE;
    else limits.multiPv = nbest;
    return new Job({
      purpose: purpose.name, request: { rules, options, position, limits },
      stm: n % 2 ? 'WHITE' : 'BLACK', ctx, deadlineMs,
    });
  },
};

module.exports = { Job, JobFactory, stateFromGame, validateState, hasSpecialBoard, isZoneFirstMove };
