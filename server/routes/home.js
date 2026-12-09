// @ts-check
'use strict';

/**
 * routes/home.js — GET /api/home: data for the lobby "Chơi" dashboard (B195, R2).
 *
 * Rooms + tournaments come from their managers (in memory); the #224 blocks read the DB via contentOf():
 *   myGame     — the room the caller is seated in, if any
 *   myMatches  — the caller's open tournament pairings (not byes, not Completed)
 *   tournaments — up to 5 draft/active tournaments, with a `registered` flag
 *   live       — up to 3 playing rooms with the most spectators (names, rule, move count — no stones)
 *   stats      — { online, playing, searching } site-wide counters (B223)
 *   news       — newest admin announcement { id, body, link, createdAt } or null (#224, DB)
 *   learn      — { total, solved } approved puzzles / solved by the caller (null for guests) (#224, DB)
 *
 * Session is optional: guests / signed-out callers get `tournaments` + `live`.
 * Never sends other users' ids — names only.
 */

const express = require('express');
// The module is callable at runtime (and tests mock it as a function); the typings only expose the named export.
const rateLimit = /** @type {typeof import('express-rate-limit').rateLimit} */ (/** @type {any} */ (require('express-rate-limit')));
const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const { readSessionIdFromHeader } = require('../utils/session-cookie');
const sessionManager = require('../managers/SessionManager');
const roomManager = require('../managers/RoomManager');
const presenceCore = require('../presence/presence-core');
const tournamentManager = require('../managers/tournament/TournamentManager');
const { TERMINAL_STATES } = require('../managers/tournament/PairingLifecycle');

const LIVE_LIMIT = 3;
const TOURNAMENT_LIMIT = 5;
const NEWS_LIMIT = 2; // #419 phone news card lists 2
const THUMB_COLS = 9; // #419 live thumbnail = a THUMB_COLS x THUMB_ROWS window of the board, not the whole history
const THUMB_ROWS = 7;

/** Axis start of a `len`-wide window over [0, size): centred on [lo, hi] when it fits, else on `focus`. */
function windowStart(lo, hi, focus, len, size) {
  if (size <= len) return 0;
  const centre = hi - lo + 1 <= len ? (lo + hi) / 2 : focus;
  return Math.max(0, Math.min(size - len, Math.round(centre - (len - 1) / 2)));
}

/**
 * #419 live-card thumbnail: the stones in a fixed window that holds every stone when they fit,
 * else the area round the last move. `cells` is row-major, '.' empty / 'b' / 'w'; `last` = index
 * of the last move inside the window or -1. ~90 bytes per game, so the polled/pushed list stays small.
 */
function thumbOf(engine) {
  const size = engine.boardSize || 15;
  const cols = Math.min(THUMB_COLS, size);
  const rows = Math.min(THUMB_ROWS, size);
  const hist = engine.moveHistory || [];
  const at = new Map(); // replay: a cell taken twice (undo/redo) keeps the later stone
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const m of hist) {
    at.set(m.y * size + m.x, m.color === 'WHITE' ? 'w' : 'b');
    x0 = Math.min(x0, m.x); x1 = Math.max(x1, m.x); y0 = Math.min(y0, m.y); y1 = Math.max(y1, m.y);
  }
  const last = hist[hist.length - 1];
  const mid = (size - 1) / 2;
  const x = last ? windowStart(x0, x1, last.x, cols, size) : Math.round(mid - (cols - 1) / 2);
  const y = last ? windowStart(y0, y1, last.y, rows, size) : Math.round(mid - (rows - 1) / 2);
  let cells = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells += at.get((y + r) * size + x + c) || '.';
  const inWin = last && last.x >= x && last.x < x + cols && last.y >= y && last.y < y + rows;
  return { x, y, cols, rows, cells, last: inWin ? (last.y - y) * cols + (last.x - x) : -1 };
}

function seatedPlayers(room) {
  return [...room.users.values()].filter((u) => u.slot === 1 || u.slot === 2);
}

function ruleOf(room) {
  const s = room.settings || {};
  return {
    winningRule: s.winningRule,
    timerMode: s.timerMode,
    timerSeconds: s.timerSeconds,
    timerIncrementSeconds: s.timerIncrementSeconds,
  };
}

function myGameOf(userId, rooms) {
  const room = rooms.getRoomByUser(userId);
  if (!room) return null;
  const me = room.users.get(userId);
  if (!me || (me.slot !== 1 && me.slot !== 2)) return null; // spectating isn't "my game"
  const opp = seatedPlayers(room).find((u) => u.userId !== userId);
  const engine = room.state === 'playing' ? room.gameState : null;
  return {
    roomId: room.roomId,
    roomName: room.roomName,
    state: room.state,
    opponent: opp ? opp.displayName : null,
    myTurn: !!(engine && engine.currentTurn === userId),
    ...ruleOf(room),
  };
}

function myMatchesOf(userId, tm) {
  const out = [];
  for (const p of tm.pairings.values()) {
    // #552: every finished state (Walkover, DoubleNoShow, ...), not only Completed.
    if (TERMINAL_STATES.has(p.state) || !p.player2EntryId) continue;
    const t = tm.getTournament(p.tournamentId);
    if (!t) continue;
    const a = t.entries.get(p.player1EntryId);
    const b = t.entries.get(p.player2EntryId);
    if (!a || !b) continue;
    const mine = a.userId === userId ? a : b.userId === userId ? b : null;
    if (!mine) continue;
    out.push({
      tournamentId: t.tournamentId,
      tournamentName: t.name,
      pairingId: p.pairingId,
      roundIndex: p.roundIndex ?? null,
      opponent: (mine === a ? b : a).displayName,
      state: p.state,
      agreedTime: p.agreedTime || null,
      deadline: p.deadline || null,
      // #561: the server assigns the match; nothing to report, the hero only waits / checks in.
      autoQueue: t.format !== 'team' && t.ruleSet?.playMode === 'autoQueue',
    });
  }
  // #550: an open round robin gives N-1 matches at once — the one to play next comes first:
  // live, then agreed (earliest time first), then pending, then unscheduled.
  const rank = { InProgress: 0, Ready: 1, Reported: 2, Negotiating: 3, Paired: 3 };
  return out.sort((x, y) => ((rank[x.state] ?? 4) - (rank[y.state] ?? 4))
    || String(x.agreedTime || '\uffff').localeCompare(String(y.agreedTime || '\uffff')));
}

function tournamentsOf(userId, tm) {
  return tm.listTournaments()
    .filter((t) => t.status === 'draft' || t.status === 'active')
    .slice(0, TOURNAMENT_LIMIT)
    .map((t) => ({
      tournamentId: t.tournamentId,
      name: t.name,
      format: t.format,
      status: t.status,
      playerCount: t.playerCount,
      registered: !!userId && t.entryUserIds.includes(userId),
    }));
}

function liveOf(rooms) {
  const out = [];
  for (const room of rooms.rooms.values()) {
    if (room.state !== 'playing' || !room.gameState) continue;
    const engine = room.gameState;
    const players = engine.players || [];
    const name = (color) => (players.find((p) => p.color === color) || {}).displayName || null;
    let viewers = 0;
    for (const u of room.users.values()) {
      if (u.slot === null && presenceCore.isConnectedMember(u)) viewers++;
    }
    out.push({
      roomId: room.roomId,
      roomName: room.roomName,
      black: name('BLACK'),
      white: name('WHITE'),
      viewers,
      boardSize: engine.boardSize,
      moves: (engine.moveHistory || []).length,
      thumb: thumbOf(engine),
      ...ruleOf(room),
    });
  }
  return out.sort((a, b) => b.viewers - a.viewers || b.moves - a.moves).slice(0, LIVE_LIMIT);
}

function playingCount(rooms) {
  let n = 0;
  for (const room of rooms.rooms.values()) if (room.state === 'playing' && room.gameState) n++;
  return n;
}

// Lazy: MatchHandler pulls in the socket layer, which this route (and its tests) should not load eagerly.
const defaultQueueCounts = () => require('../socket/handlers/MatchHandler').queueCounts();
const defaultOnline = () => require('../socket/state').getOnlineUsersCount();
const defaultQueueEta = () => require('../socket/handlers/MatchHandler').queueEstimates();

const EMPTY_CONTENT = (member) => ({ news: [], learn: null });

/**
 * DB-backed blocks (#224). Lazy requires, so tests that fake the managers never open the DB.
 * Fail-soft: a DB error drops these blocks (logged) instead of failing the live/tournament half.
 */
function defaultContent(member) {
  try {
    return readContent(member);
  } catch (err) {
    require('../utils/logger').warn('[home] content blocks unavailable: ' + err.message);
    return EMPTY_CONTENT(member);
  }
}

function readContent(member) {
  return {
    news: require('../managers/NewsService').recent(NEWS_LIMIT),
    learn: require('../managers/PuzzleService').learnSummary(member),
  };
}

/**
 * Build the dashboard payload. `user` is a session ({ userId, isGuest }) or null.
 * Managers are injected so tests can pass fakes.
 */
function buildHome(user, rooms = roomManager, tm = tournamentManager, queueCounts = defaultQueueCounts, queueEta = defaultQueueEta, online = defaultOnline, content = defaultContent) {
  const member = user && !user.isGuest ? user.userId : null;
  const seatedId = user ? user.userId : null; // guests can sit in casual rooms too
  const queue = queueCounts();
  return {
    myGame: seatedId ? myGameOf(seatedId, rooms) : null,
    myMatches: member ? myMatchesOf(member, tm) : [],
    tournaments: tournamentsOf(member, tm),
    live: liveOf(rooms),
    queue, // { 'caro|5+3': n } — quick-match waiters per rule|time (B210)
    stats: { online: online(), playing: playingCount(rooms), searching: Object.values(queue).reduce((a, b) => a + b, 0) },
    queueEta: queueEta(), // { 'caro|5+3': seconds } — median recent wait, only with enough samples
    ...content(member),
  };
}

const router = express.Router();

router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req) => ipKeyGenerator(getClientIpFromReq(req) || ''),
}));

router.get('/', (req, res, next) => {
  try {
    const sid = readSessionIdFromHeader(req.headers.cookie);
    const session = sid ? sessionManager.getValidSession(sid) : null;
    res.set('Cache-Control', 'no-store');
    res.json(buildHome(session));
  } catch (err) {
    next(err);
  }
});

// B225: socket/home-feed.js pushes liveOf/playingCount between polls.
module.exports = Object.assign(router, { buildHome, liveOf, playingCount });
