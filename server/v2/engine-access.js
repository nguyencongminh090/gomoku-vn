'use strict';

// Internal analysis and server-sequenced Accuracy Check share one session and live-play policy.
const { replayMetadata } = require('../managers/opening-record');
const { replayEvidence } = require('./accuracy-replay');
const sessions = require('../managers/SessionManager');
const config = require('../config');
const accuracyService = require('../managers/AccuracyService');
const { ROLES } = require('../utils/roles');
const { budget } = require('../engine/purposes/AccuracyPurpose');
const database = require('../db/database');
const roomManager = require('../managers/RoomManager');
const EngineHandler = require('../socket/handlers/EngineHandler');
const { tournamentGameMap } = require('../socket/tournamentState');
const { stateFromGame, validateState } = require('../engine/Job');
const { ERR, RULE_IDS, WALL_SECOND_MOVE_DISTANCE } = require('../engine/constants');

const IN_LIVE_GAME = 'ENGINE_IN_LIVE_GAME';
const ANALYSIS = 'analysis';
const SWEEP_MS = 1000;
/** Same budget on every device, so nodes/s compares across devices. */
const JOB = Object.freeze({ nbest: 1, maxNode: 2000000, deadlineMs: 8000 });
/** Lease IDs currently inside analyze() (guards the microtask gap before EngineService._execute sets transport.inFlight). */
const analyzing = new Set();

const LAB_ID = 'lab';
const LAB_STATE = Object.freeze({
  boardSize: 15, winningRule: 'freestyle', walls: [], portals: [], torus: false, firstMoveZones: [],
  moves: [{ x: 7, y: 7 }, { x: 8, y: 8 }, { x: 8, y: 7 }, { x: 6, y: 7 }, { x: 7, y: 6 }],
});

const seats = (game, userId) => !!game && game.status !== 'finished'
  && (game.players || []).some((p) => p.userId === userId);

function inLiveGame(userId) {
  const room = roomManager.getRoomByUser(userId);
  if (room && seats(room.gameState, userId)) return true;
  for (const m of tournamentGameMap.values()) if (seats(m.engine, userId)) return true;
  return false;
}

/** Saved game → EngineGameState, or null. */
function savedState(gameId, source, pin, verify = false) {
  if (typeof gameId !== 'string' || !gameId || (source !== undefined && source !== 'tournament')) return null;
  const g = source === 'tournament' ? database.getTournamentGameById(gameId) : database.getGameById(gameId);
  if (!g || !g.ended_at || g.private || g.is_private || (g.visibility && g.visibility !== 'public')) return null;
  const list = (json) => Array.isArray(json) ? json : JSON.parse(json || '[]');
  const moveHistory = list(g.moves);
  // libgomo assigns colors by ply. Never replay an explicitly different color as its opponent.
  if (moveHistory.some((m, i) => m.color !== undefined && m.color !== (i % 2 ? 'WHITE' : 'BLACK'))) return null;
  const state = stateFromGame({
    boardSize: g.board_size, settings: { winningRule: g.winning_rule }, walls: list(g.walls), portals: list(g.portals), moveHistory,
  });
  if (pin) {
    const { replayId, placements } = replayMetadata({
      ...g, moves: moveHistory, walls: state.walls, portals: state.portals,
    }, database);
    // EngineHandler reuses the authorization context from grant through result delivery.
    if (pin.replayId && pin.replayId !== replayId) throw new Error('Changed replay');
    if (verify && !pin.replay) pin.replay = replayEvidence(state, moveHistory.map(m => m.color), placements);
    pin.replayId = replayId;
  }
  return state;
}

const codeOf = (e) => ([ERR.BAD_STATE, ERR.RULE_UNSUPPORTED].includes(e?.code) ? e.code : ERR.FORBIDDEN);

/** true | ERR code (or throws). `pin` = an Accuracy context that receives the replayId; null = plain analysis. */
function checkReplay(gameId, source, pin) {
  const state = savedState(gameId, source, pin);
  if (!state || !state.moves.length) return ERR.FORBIDDEN;
  // Pre-migration replays have no known rule. JobFactory's Freestyle default would change the game.
  if (pin && (typeof state.winningRule !== 'string' || !Object.hasOwn(RULE_IDS, state.winningRule))) {
    return ERR.RULE_UNSUPPORTED;
  }
  validateState(state);
  const occupied = new Set();
  const endpoints = state.portals.flatMap(({ a, b }) => [a, b]);
  for (const c of [...state.walls, ...endpoints, ...state.moves]) {
    const key = c.x + ',' + c.y;
    if (occupied.has(key)) return ERR.BAD_STATE;
    occupied.add(key);
  }
  if (pin && state.walls.length) {
    // GameEngine.makeMove uses the eight neighbours and Chebyshev distance.
    const [first, , third] = state.moves;
    const distance = c => Math.max(Math.abs(c.x - first.x), Math.abs(c.y - first.y));
    if (!state.walls.some(w => distance(w) === 1)
        || (third && distance(third) < WALL_SECOND_MOVE_DISTANCE)) return ERR.BAD_STATE;
  }
  return true;
}

/** May this replay be checked at all, whoever runs it? → { replayId } | { code } */
function accuracyTarget(gameId, source) {
  const pin = {};
  try {
    const verdict = checkReplay(gameId, source, pin);
    if (verdict !== true) return { code: verdict };
    // The run also replays the moves. Refuse a broken history here instead of queueing it.
    savedState(gameId, source, pin, true);
    return { replayId: pin.replayId };
  } catch (e) {
    return { code: codeOf(e) };
  }
}

function authorize(context) {
  const { user, socket, purpose, gameId, source, mode, preset } = context;
  try {
    const accuracy = purpose === 'accuracy';
    if (!accuracy && purpose !== ANALYSIS) return ERR.FORBIDDEN;
    if (accuracy && (!budget(mode, preset) || gameId === LAB_ID)) return ERR.BAD_REQUEST;
    if (!socket?.sessionId || !user?.userId || user.isGuest) return ERR.FORBIDDEN;
    const session = sessions.getValidSession(socket.sessionId);
    if (!session || session.isGuest || session.userId !== user.userId) return ERR.FORBIDDEN;
    const account = database.getUserById(user.userId);
    if (!account || account.locked_at != null || !ROLES.includes(account.role)) return ERR.FORBIDDEN;
    if (!config.ENGINE_OWNER_IDS.has(user.userId)) return ERR.FORBIDDEN;
    if (inLiveGame(user.userId)) return IN_LIVE_GAME;
    if (gameId === LAB_ID) return true;
    return checkReplay(gameId, source, accuracy ? context : null);
  } catch (e) {
    return codeOf(e);
  }
}

/** The position to search: { state, ply } | null when there is no such saved game. */
function position(gameId, askedPly, source) {
  if (gameId === LAB_ID) return { state: { ...LAB_STATE, moves: LAB_STATE.moves.slice() }, ply: LAB_STATE.moves.length };
  const state = savedState(gameId, source);
  if (!state) return null;
  // Default: before the last move (after a five there is nothing left to search).
  const last = Math.max(0, state.moves.length - 1);
  const ply = Number.isInteger(askedPly) && askedPly >= 0 ? Math.min(askedPly, last) : last;
  state.moves = state.moves.slice(0, ply);
  return { state, ply };
}

/** Keeps this run's readings on the lease and saves them with the last one (#645). A run that stops early saves nothing. */
function collect(lease, reading) {
  if (reading.ply === 0) lease.readings = [];
  lease.readings.push(reading);
  if (lease.readings.length === reading.total) {
    accuracyService.save({ gameId: lease.gameId, source: lease.source, replayId: lease.replayId, mode: lease.mode, preset: lease.preset,
      seconds: Math.round((Date.now() - lease.startedAt) / 1000), readings: lease.readings });
  }
  return { ok: true, ...reading };
}

async function analyze(socket, payload, accuracy = false) {
  const p = payload || {};
  const userId = socket.user.userId;
  const lease = typeof p.leaseId === 'string' ? EngineHandler.getLeaseManager().owned(p.leaseId, socket.id) : null;
  const service = lease && EngineHandler.getService(lease.id);
  if (!service) return { ok: false, code: ERR.NO_LEASE };
  if (lease.purpose !== (accuracy ? 'accuracy' : ANALYSIS)) return { ok: false, code: ERR.FORBIDDEN };
  if (inLiveGame(userId)) {
    EngineHandler.revokeLease(lease.id);
    return { ok: false, code: IN_LIVE_GAME };
  }
  if (analyzing.has(lease.id) || (service.transport && service.transport.inFlight)) return { ok: false, code: ERR.BUSY };
  if (service.transport && service.transport.ready === false) return { ok: false, code: ERR.NOT_READY };
  if (lease.gameId !== p.gameId || !EngineHandler.recheck(lease)) return { ok: false, code: ERR.FORBIDDEN };
  let pos;
  let total;
  if (accuracy) {
    if (Object.keys(p).some(k => k !== 'leaseId' && k !== 'gameId')) return { ok: false, code: ERR.BAD_REQUEST };
    let state;
    try { state = savedState(lease.gameId, lease.source, lease, true); }
    catch { return { ok: false, code: ERR.BAD_STATE }; }
    if (!state) return { ok: false, code: ERR.BAD_STATE };
    const ply = lease.nextPly;
    if (ply === 0) lease.startedAt = Date.now();
    total = state.moves.length;
    if (ply >= total) return { ok: false, code: ERR.STALE };
    // Rapfi cannot enforce the first-move zone (see EngineService.playOpponent).
    if (ply === 0 && state.walls.length) {
      lease.nextPly++;
      return collect(lease, { ply, total, build: lease.buildId, variant: lease.variant,
        replayId: lease.replayId, evidence: lease.replay[ply], winrateBlack: null, reached: false, stats: null });
    }
    state.moves = state.moves.slice(0, ply);
    pos = { state, ply };
  } else pos = position(p.gameId, p.ply, lease.source);
  if (!pos) return { ok: false, code: ERR.FORBIDDEN };
  analyzing.add(lease.id);
  let r;
  try {
    r = await service.submit(lease.purpose, accuracy
      ? { state: pos.state, mode: lease.mode, preset: lease.preset }
      : { state: pos.state, ...JOB });
  } finally {
    analyzing.delete(lease.id);
  }
  if (inLiveGame(userId)) {
    EngineHandler.revokeLease(lease.id);
    return { ok: false, code: IN_LIVE_GAME };
  }
  if (!EngineHandler.recheck(lease)) return { ok: false, code: ERR.STALE };
  if (!r.ok) return { ok: false, code: r.code };
  const b = r.result.best;
  if (accuracy) {
    const { stats, reached = false } = r.result;
    lease.nextPly++;
    return collect(lease, { ply: pos.ply, total, build: lease.buildId, variant: lease.variant,
      replayId: lease.replayId, evidence: lease.replay[pos.ply], winrateBlack: b?.evalBlack.winrate ?? null, reached, stats });
  }
  return {
    ok: true, ply: pos.ply, variant: service.transport.variant, threads: service.transport.threads || 1,
    best: b && { line: b.line.slice(0, 8), depth: b.depth, winrateBlack: b.evalBlack.winrate, mateIn: b.evalBlack.mateIn, mateUnknown: b.evalBlack.mateUnknown },
    stats: r.result.stats,
  };
}

function sweep() {
  const leases = EngineHandler.getLeaseManager();
  for (const l of leases.list()) {
    if (![ANALYSIS, 'accuracy'].includes(l.purpose)) continue;
    if (inLiveGame(l.userId)) EngineHandler.revokeLease(l.id);
    else EngineHandler.recheck(l);
  }
}

function wire(io) {
  EngineHandler.setAuthorizer(ANALYSIS, authorize);
  EngineHandler.setAuthorizer('accuracy', authorize);
  io.on('connection', (socket) => {
    if (socket.connected === false || socket.disconnected) return;
    socket.on('v2:accuracy', (payload, ack) => {
      if (typeof ack === 'function') analyze(socket, payload, true).then(ack, () => ack({ ok: false, code: ERR.ENGINE_ERROR }));
    });
    socket.on('v2:analyze', (payload, ack) => {
      if (typeof ack !== 'function') return;
      analyze(socket, payload).then(ack, (e) => {
        const code = e && typeof e.code === 'string' && e.code.startsWith('ENGINE_') ? e.code : ERR.ENGINE_ERROR;
        ack({ ok: false, code });
      });
    });
  });
  const timer = setInterval(sweep, SWEEP_MS);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { wire, authorize, accuracyTarget, analyze, sweep, inLiveGame, IN_LIVE_GAME };
