'use strict';

/**
 * F642 — auto-queue: an assigned player goes straight to the match page, which is the check-in.
 * Real TournamentManager + real TournamentMatchHandler; only socket/state and io are faked.
 */

jest.useFakeTimers();

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const mockSockets = new Map(); // socketId -> socket (live sockets only)
jest.mock('../socket/state', () => ({
  findSocketsByUserId: jest.fn((_io, userId, exceptId) => [...mockSockets.values()]
    .filter((s) => s.user.userId === userId && s.id !== exceptId)),
  getActiveSockets: jest.fn((userId) => [...mockSockets.values()].filter((s) => s.user.userId === userId)),
  isSocketAway: jest.fn(() => false),
  drainState: { draining: false },
}));

const config = require('../config');
const tournamentManager = require('../managers/tournament/TournamentManager');
const tournamentState = require('../socket/tournamentState');
const database = require('../db/database');
const TMH = require('../socket/handlers/TournamentMatchHandler');
const { TERMINAL_STATES } = require('../managers/tournament/PairingLifecycle');

const NOW = new Date('2027-05-10T08:00:00Z');
const GRACE = config.AUTO_QUEUE_GRACE_MS;
let seq = 0;
let sockSeq = 0;
let clock = NOW.getTime();

function makeIo() {
  const rooms = new Map();
  const io = {
    emitted: [],
    to: (room) => ({ emit: (event, data) => io.emitted.push({ room, event, data }) }),
    in: (room) => ({ socketsLeave: () => {
      for (const id of rooms.get(room) || []) mockSockets.get(id)?.rooms.delete(room);
      rooms.delete(room);
    } }),
    sockets: { adapter: { rooms }, sockets: mockSockets },
  };
  return io;
}

function makeSocket(io, u, auth = {}) {
  sockSeq++;
  const handlers = {};
  const s = {
    id: `ws${sockSeq}`,
    user: { ...u },
    ticketVerified: true,
    handshake: { auth: { roomPage: false, ...auth } },
    rooms: new Set(),
    emitted: [],
    join(room) {
      this.rooms.add(room);
      if (!io.sockets.adapter.rooms.has(room)) io.sockets.adapter.rooms.set(room, new Set());
      io.sockets.adapter.rooms.get(room).add(this.id);
    },
    leave(room) { this.rooms.delete(room); io.sockets.adapter.rooms.get(room)?.delete(this.id); },
    emit(event, data) { this.emitted.push({ event, data }); },
    on(event, fn) { handlers[event] = fn; },
    to: () => ({ emit: () => {} }),
  };
  s.fire = (event, payload) => handlers[event](payload);
  /** Drop the connection: untracked first, as socket.io does before 'disconnect'. */
  s.drop = () => { mockSockets.delete(s.id); handlers.disconnecting?.(); handlers.disconnect?.(); };
  mockSockets.set(s.id, s);
  TMH.register(io, s);
  return s;
}

const events = (s, name) => s.emitted.filter((e) => e.event === name);

function user() {
  seq++;
  const u = { userId: `wq${seq}`, displayName: `WQ${seq}`, isGuest: false };
  database.createUser({ id: u.userId, username: `wquser${seq}`, passwordHash: 'x', displayName: u.displayName, createdAt: new Date().toISOString() });
  return u;
}

function advance(ms) {
  clock += ms;
  jest.setSystemTime(new Date(clock));
  tournamentState._sweep();
}

let io;
let offs = [];
function on(event, fn) { tournamentManager.on(event, fn); offs.push(() => tournamentManager.off(event, fn)); }

/** A 2-player auto-queue tournament wired like TournamentHandler.init (pairing_ready / pairing_changed). */
function setup({ playMode = 'autoQueue', format = 'round_robin', ruleSet = {} } = {}) {
  clock = NOW.getTime();
  jest.setSystemTime(NOW);
  io = makeIo();
  on('pairing_ready', ({ tournamentId, pairingId }) => TMH.startMatch(io, tournamentId, pairingId));
  on('pairing_changed', ({ pairingId }) => {
    const p = tournamentManager.getPairing(pairingId);
    if (p && TERMINAL_STATES.has(p.state)) TMH.closeWaiting(io, pairingId);
  });
  const organizer = user();
  const t = tournamentManager.createTournament(organizer, {
    format, ruleSet: { playMode, boardSize: 15, timerMode: 'per_move', timerSeconds: 30, ...ruleSet },
  }).tournament;
  const a = user();
  const b = user();
  tournamentManager.registerPlayer(a, t.tournamentId);
  tournamentManager.registerPlayer(b, t.tournamentId);
  expect(tournamentManager.startTournament(organizer.userId, t.tournamentId).error).toBeUndefined();
  const pairing = tournamentManager.listPairings(t.tournamentId).find((p) => p.player2EntryId !== null);
  const ctx = { tid: t.tournamentId, pid: pairing.pairingId, a, b, pairing: () => tournamentManager.getPairing(pairing.pairingId) };
  ctx.open = (u, extra = {}) => {
    const s = makeSocket(io, u, { page: 'tmatch', tmatchPairingId: ctx.pid, ...extra });
    s.fire('tmatch:subscribe', { tournamentId: ctx.tid, pairingId: ctx.pid });
    return s;
  };
  return ctx;
}

afterEach(() => {
  offs.forEach((f) => f());
  offs = [];
  mockSockets.clear();
  for (const pid of [...tournamentState.tournamentGameMap.keys()]) TMH.forceCancelMatch(makeIo(), 'x', pid);
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentState.pendingDeadlines.clear();
});

describe('F642 waiting room on the match page', () => {
  test('first arrival is checked in and waits; no game yet', () => {
    const c = setup();
    expect(c.pairing().state).toBe('Ready');
    const s = c.open(c.a);
    expect(events(s, 'tmatch:error')).toEqual([]);
    const w = events(s, 'tmatch:waiting');
    expect(w).toHaveLength(1);
    expect(w[0].data).toMatchObject({ tournamentId: c.tid, pairingId: c.pid, opponent: { displayName: c.b.displayName } });
    expect(w[0].data.noShowAt).toBe(NOW.getTime() + GRACE);
    expect(c.pairing().readyPlayers.size).toBe(1);
    expect(tournamentState.tournamentGameMap.has(c.pid)).toBe(false);
  });

  test('second arrival starts the game with zero clicks: both get tmatch:init, the arriver no waiting', () => {
    const c = setup();
    const sa = c.open(c.a);
    const sb = c.open(c.b);
    expect(c.pairing().state).toBe('InProgress');
    expect(tournamentState.tournamentGameMap.has(c.pid)).toBe(true);
    const inits = io.emitted.filter((e) => e.event === 'tmatch:init' && e.room === TMH.matchRoom(c.pid));
    expect(inits).toHaveLength(1);
    expect(sa.rooms.has(TMH.matchRoom(c.pid))).toBe(true);
    expect(sb.rooms.has(TMH.matchRoom(c.pid))).toBe(true);
    expect(events(sb, 'tmatch:waiting')).toEqual([]);
    // Both match-page tabs got their control state (F573).
    expect(events(sa, 'tmatch:control').at(-1).data.controlling).toBe(true);
    expect(events(sb, 'tmatch:control').at(-1).data.controlling).toBe(true);
  });

  test('a check-in that lapsed while waiting on the page is renewed when the opponent arrives', () => {
    const c = setup();
    c.open(c.a);
    const first = [...c.pairing().readyPlayers][0];
    c.pairing().readyAt.set(first, Date.now() - config.TOURNAMENT_CHECKIN_TTL_MS - 1); // TTL shorter than the wait (env)
    c.open(c.b);
    expect(c.pairing().state).toBe('InProgress');
  });

  test('leaving the page (last tab) withdraws the check-in, so the opponent arriving waits instead of starting', () => {
    const c = setup();
    const sa = c.open(c.a);
    sa.fire('tmatch:unsubscribe', { pairingId: c.pid });
    expect(c.pairing().readyPlayers.size).toBe(0);
    const sb = c.open(c.b);
    expect(c.pairing().state).toBe('Ready');
    expect(events(sb, 'tmatch:waiting')).toHaveLength(1);
    // Coming back re-checks in and starts.
    c.open(c.a);
    expect(c.pairing().state).toBe('InProgress');
  });

  test('one tab of two leaving keeps the check-in; a disconnect of the last one withdraws it', () => {
    const c = setup();
    const t1 = c.open(c.a);
    const t2 = c.open(c.a);
    t1.fire('tmatch:unsubscribe', { pairingId: c.pid });
    expect(c.pairing().readyPlayers.size).toBe(1);
    t2.drop();
    expect(c.pairing().readyPlayers.size).toBe(0);
  });

  test('a socket on another page does not count as on the waiting page', () => {
    const c = setup();
    const sa = c.open(c.a);
    makeSocket(io, c.a, { page: 'lobby' });
    sa.drop();
    expect(c.pairing().readyPlayers.size).toBe(0);
  });

  test('no-show: the waiting player wins by walkover and the page is told', () => {
    const c = setup();
    const sa = c.open(c.a);
    advance(GRACE + 1);
    expect(c.pairing().state).toBe('Walkover');
    const closed = io.emitted.filter((e) => e.event === 'tmatch:waiting_closed');
    expect(closed).toHaveLength(1);
    expect(closed[0].data).toMatchObject({ pairingId: c.pid, state: 'Walkover', reason: 'walkover', winnerUserId: c.a.userId });
    expect(sa.rooms.has(TMH.matchRoom(c.pid))).toBe(false);
  });

  test('left the page before the grace: still present in the window, so the walkover claim holds', () => {
    const c = setup();
    const sa = c.open(c.a);
    sa.drop();
    advance(GRACE + 1);
    expect(c.pairing().state).toBe('Walkover');
    expect(c.pairing().result.winnerEntryId).toBe([c.pairing().player1EntryId, c.pairing().player2EntryId]
      .find((e) => tournamentManager.getTournament(c.tid).entries.get(e).userId === c.a.userId));
  });

  test('A came and left, B came and stayed: B wins the walkover (a live check-in beats a past visit)', () => {
    const c = setup();
    const sa = c.open(c.a);
    sa.fire('tmatch:unsubscribe', { pairingId: c.pid });
    const sb = c.open(c.b);
    advance(GRACE + 1);
    expect(c.pairing().state).toBe('Walkover');
    expect(tournamentManager.getTournament(c.tid).entries.get(c.pairing().result.winnerEntryId).userId).toBe(c.b.userId);
    expect(events(sb, 'tmatch:waiting')).toHaveLength(1);
  });

  test('both came and left before the grace: nobody checked in, both were present -> double no-show rule', () => {
    const c = setup();
    c.open(c.a).fire('tmatch:unsubscribe', { pairingId: c.pid });
    c.open(c.b).fire('tmatch:unsubscribe', { pairingId: c.pid });
    advance(GRACE + 1);
    expect(c.pairing().state).toBe('DoubleNoShow');
  });

  test('nobody came: double no-show, nothing to tell (empty room)', () => {
    const c = setup();
    advance(GRACE + 1);
    expect(c.pairing().state).toBe('DoubleNoShow');
    expect(io.emitted.filter((e) => e.event === 'tmatch:waiting_closed')).toEqual([]);
  });

  test('a player of another pairing and a spectator still get NO_ACTIVE_MATCH', () => {
    const c = setup();
    const outsider = user();
    const s = c.open(outsider);
    expect(events(s, 'tmatch:error')[0].data.code).toBe('NO_ACTIVE_MATCH');
    expect(events(s, 'tmatch:waiting')).toEqual([]);
    expect(c.pairing().readyPlayers.size).toBe(0);
  });

  test('wrong tournamentId for the pairing: NO_ACTIVE_MATCH, no check-in', () => {
    const c = setup();
    const s = makeSocket(io, c.a, { page: 'tmatch' });
    s.fire('tmatch:subscribe', { tournamentId: 'nope', pairingId: c.pid });
    expect(events(s, 'tmatch:error')[0].data.code).toBe('NO_ACTIVE_MATCH');
    expect(c.pairing().readyPlayers.size).toBe(0);
  });

  test('scheduled round robin: a Ready pairing is not checked in from the match page', () => {
    const c = setup({ playMode: 'scheduled' });
    const p = c.pairing();
    expect(p.state).toBe('Negotiating');
    const s = c.open(c.a);
    expect(events(s, 'tmatch:error')[0].data.code).toBe('NO_ACTIVE_MATCH');
  });

  test('mid-series Ready (game 2+) keeps the Ready button: the page does not check in', () => {
    const c = setup({ ruleSet: { seriesMode: 'fixedCount', seriesGameCount: 2 } });
    c.open(c.a);
    c.open(c.b);
    expect(c.pairing().state).toBe('InProgress');
    const winner = c.pairing().player1EntryId;
    TMH.forceCancelMatch(makeIo(), c.tid, c.pid); // drop the live engine; the result comes from the manager
    expect(tournamentManager.recordPairingResult(c.tid, c.pid, winner).error).toBeUndefined();
    expect(c.pairing().state).toBe('Ready');
    expect(tournamentManager.isAutoQueueWaiting(c.pairing())).toBe(false);
    const s = c.open(c.b);
    expect(events(s, 'tmatch:waiting')).toEqual([]);
    expect(c.pairing().readyPlayers.size).toBe(0);
  });
});
