'use strict';

/**
 * engine-access.js — who may run the client-hosted engine in the v2 prototype, and the one job it runs (F580).
 * Wired only when V2_ENABLED=true; leases also need ENGINE_LEASES_ENABLED=true. The bot seat is #407.
 *
 *   v2:analyze {leaseId, gameId, ply?}  C→S  ack {ok, ply, variant, threads, best, stats} | {ok:false, code}
 *                                            gameId 'lab' = one fixed position, to measure a device without a game
 *   v2:engine_release {leaseId}         C→S  the SPA left the engine's route: v1 leases end with the page's socket,
 *                                            v2 keeps its socket
 *
 * Owner rule (planning.md § EngineManager): no lease while the user is in a live game against a human, in any tab.
 * Checked when the lease is asked for, again per job, and by a sweep that ends a lease whose owner started a
 * game since. All three act on `analysis` leases only (#590): a bot-seat lease (#407) lives inside a live game.
 * Only a SAVED game can be analysed: it is finished and already public (/api/games/:id), and a live
 * game is never in that table. (The room drops its game object the moment it ends, so the room cannot be asked.)
 * The position comes from the database, never from the client.
 */

const database = require('../db/database');
const roomManager = require('../managers/RoomManager');
const EngineHandler = require('../socket/handlers/EngineHandler');
const { tournamentGameMap } = require('../socket/tournamentState');
const { stateFromGame, validateState } = require('../engine/RuleMapper');
const { ERR, RULE_IDS } = require('../engine/constants');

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
function savedState(gameId) {
  const g = typeof gameId === 'string' ? database.getGameById(gameId) : null;
  if (!g || !g.ended_at) return null;
  const list = (json) => JSON.parse(json || '[]');
  return stateFromGame({
    boardSize: g.board_size, settings: { winningRule: g.winning_rule }, walls: list(g.walls), portals: list(g.portals), moveHistory: list(g.moves),
  });
}

/** EngineHandler authorizer for the `analysis` purpose. */
function authorize({ user, purpose, gameId }) {
  if (purpose !== ANALYSIS) return ERR.FORBIDDEN;
  if (inLiveGame(user.userId)) return IN_LIVE_GAME;
  if (gameId === LAB_ID) return true;
  const state = savedState(gameId);
  if (!state) return ERR.FORBIDDEN;
  if (!Object.prototype.hasOwnProperty.call(RULE_IDS, state.winningRule || 'freestyle')) return ERR.RULE_UNSUPPORTED;
  try { validateState(state); } catch (e) { return (e && typeof e.code === 'string' && e.code.startsWith('ENGINE_')) ? e.code : ERR.BAD_STATE; }
  return true;
}

/** The position to search: { state, ply } | null when there is no such saved game. */
function position(gameId, askedPly) {
  if (gameId === LAB_ID) return { state: { ...LAB_STATE, moves: LAB_STATE.moves.slice() }, ply: LAB_STATE.moves.length };
  const state = savedState(gameId);
  if (!state) return null;
  // Default: before the last move (after a five there is nothing left to search).
  const last = Math.max(0, state.moves.length - 1);
  const ply = Number.isInteger(askedPly) && askedPly >= 0 ? Math.min(askedPly, last) : last;
  state.moves = state.moves.slice(0, ply);
  return { state, ply };
}

async function analyze(socket, payload) {
  const p = payload || {};
  const userId = socket.user.userId;
  const lease = typeof p.leaseId === 'string' ? EngineHandler.getLeaseManager().owned(p.leaseId, socket.id) : null;
  const service = lease && EngineHandler.getService(lease.id);
  if (!service) return { ok: false, code: ERR.NO_LEASE };
  if (lease.purpose !== ANALYSIS) return { ok: false, code: ERR.FORBIDDEN };
  if (inLiveGame(userId)) {
    EngineHandler.revokeLease(lease.id);
    return { ok: false, code: IN_LIVE_GAME };
  }
  if (analyzing.has(lease.id) || (service.transport && service.transport.inFlight)) return { ok: false, code: ERR.BUSY };
  if (service.transport && service.transport.ready === false) return { ok: false, code: ERR.NOT_READY };
  const pos = lease.gameId === p.gameId ? position(p.gameId, p.ply) : null;
  if (!pos) return { ok: false, code: ERR.FORBIDDEN };
  analyzing.add(lease.id);
  let r;
  try {
    r = await service.submit('analysis', { state: pos.state, ...JOB });
  } finally {
    analyzing.delete(lease.id);
  }
  if (inLiveGame(userId)) {
    EngineHandler.revokeLease(lease.id);
    return { ok: false, code: IN_LIVE_GAME };
  }
  if (!r.ok) return { ok: false, code: r.code };
  const b = r.result.best;
  return {
    ok: true, ply: pos.ply, variant: service.transport.variant, threads: service.transport.threads || 1,
    best: b && { line: b.line.slice(0, 8), depth: b.depth, winrateBlack: b.evalBlack.winrate, mateIn: b.evalBlack.mateIn },
    stats: r.result.stats,
  };
}

function release(socket, payload) {
  const id = payload && payload.leaseId;
  if (typeof id === 'string' && EngineHandler.getLeaseManager().owned(id, socket.id)) EngineHandler.revokeLease(id);
}

function sweep() {
  const leases = EngineHandler.getLeaseManager();
  for (const l of leases.list()) if (l.purpose === ANALYSIS && inLiveGame(l.userId)) EngineHandler.revokeLease(l.id);
}

function wire(io) {
  EngineHandler.setAuthorizer(ANALYSIS, authorize);
  io.on('connection', (socket) => {
    if (socket.connected === false || socket.disconnected) return;
    socket.on('v2:analyze', (payload, ack) => {
      if (typeof ack !== 'function') return;
      analyze(socket, payload).then(ack, (e) => {
        const code = e && typeof e.code === 'string' && e.code.startsWith('ENGINE_') ? e.code : ERR.ENGINE_ERROR;
        ack({ ok: false, code });
      });
    });
    socket.on('v2:engine_release', (payload) => release(socket, payload));
  });
  const timer = setInterval(sweep, SWEEP_MS);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { wire, authorize, analyze, release, sweep, inLiveGame, IN_LIVE_GAME };
