'use strict';

/**
 * graceful-drain.test.js — F525 (features/graceful-drain): SIGTERM saves ongoing games, the next boot puts them
 * back, the clock resumes from the saved remaining time, and a player who never comes back falls into the
 * normal disconnect path after the rejoin window.
 *
 * Real state.js, RoomManager, GameEngine, TimerManager, DisconnectHandler, GameHandler; DB stubbed.
 */

jest.useFakeTimers();

jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ scheduleHomeUpdate: jest.fn(), register: jest.fn() }));
jest.mock('../managers/rank-cache', () => ({ standingOf: () => null, ratingsOf: () => ({}), onChange: () => {} }));
jest.mock('../db/database', () => ({ saveGame: jest.fn() }));
jest.mock('../managers/AbandonmentService', () => ({ record: jest.fn(), budgetFor: jest.fn((id, base) => base), cooldownLeftMs: jest.fn(() => 0) }));
jest.mock('../managers/RatingService', () => ({ ...jest.requireActual('../managers/RatingService'), recordGame: jest.fn(() => true) }));

const fs = require('fs');
const os = require('os');
const path = require('path');
const codec = require('../managers/room-snapshot');
const state = require('../socket/state');
const roomManager = require('../managers/RoomManager');
const { GameEngine } = require('../managers/GameEngine');
const TimerManager = require('../managers/TimerManager');
const DisconnectHandler = require('../socket/handlers/DisconnectHandler');
const drain = require('../socket/drain');
const database = require('../db/database');
const ChallengeSeries = require('../managers/ChallengeSeries');
const { startGame } = require('../socket/handlers/GameHandler');

const TTL = 120_000;
const REJOIN = 30_000;
let dir; let file;

function makeIo() {
  const log = [];
  const io = { log, emit: (event, data) => log.push({ to: '*', event, data }), to: (t) => ({ emit: (event, data) => log.push({ to: t, event, data }) }), in: () => ({ socketsLeave() {} }) };
  return io;
}
const events = (io, name) => io.log.filter((e) => e.event === name);
function makeSocket(userId) {
  return { id: 's-' + userId + Math.random(), user: { userId, displayName: userId.toUpperCase(), isGuest: false }, data: {}, emit() {}, join() {}, leave() {}, to: () => ({ emit() {} }) };
}

const P1 = 'a'; const P2 = 'b';
const roundtrip = (engine) => codec.decodeEngine(JSON.parse(JSON.stringify(codec.encodeEngine(engine))));
const fields = (engine) => JSON.stringify(codec.encodeEngine(engine));
const freestyle = (opts = {}) => new GameEngine({
  roomId: 'r', boardSize: 15, winningRule: 'freestyle',
  players: [{ userId: P1, displayName: 'A', color: 'BLACK' }, { userId: P2, displayName: 'B', color: 'WHITE' }], ...opts,
});

/** A room with a game: a (BLACK) vs b (WHITE) seated, viewer v watching, `moves` stones played, clock running. */
function setupRoom({ moves = 2, ranked = false, settings = { timerMode: 'per_game', timerSeconds: 600 }, creator = 'a' } = {}) {
  const room = roomManager.createRoom({ userId: creator, displayName: creator.toUpperCase(), isGuest: false }, settings).room;
  for (const id of ['a', 'b', 'v'].filter((x) => x !== creator)) roomManager.joinRoom({ userId: id, displayName: id.toUpperCase(), isGuest: false }, room.roomId);
  roomManager.sitDown('a', 1);
  roomManager.sitDown('b', 2);
  Object.assign(room.settings, settings);
  const engine = freestyle({ roomId: room.roomId });
  engine.ranked = ranked;
  const cells = [[7, 7], [8, 8], [7, 8], [8, 7]];
  for (let i = 0; i < moves; i++) engine.makeMove(i % 2 ? 'b' : 'a', ...cells[i]);
  room.gameState = engine;
  room.state = 'playing';
  room._moveAcks = new Map([['m1', { x: 7, y: 7, moveCount: 1 }]]);
  const timer = new TimerManager({ roomId: room.roomId, mode: settings.timerMode, seconds: settings.timerSeconds, blackPlayerId: 'a', whitePlayerId: 'b' });
  timer.activeColor = engine.currentTurn === 'a' ? 'black' : 'white';
  state.timerMap.set(room.roomId, timer);
  timer.start();
  return { room, engine, timer };
}

/** What a new process sees: no rooms, no clocks, not draining. */
function freshProcess() {
  for (const t of state.timerMap.values()) t.stop();
  state.timerMap.clear();
  for (const id of [...roomManager.rooms.keys()]) roomManager.rooms.delete(id);
  roomManager.userRoomMap.clear();
  state.drainState.draining = false;
}

beforeEach(() => {
  database.saveGame.mockClear();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drain-'));
  file = path.join(dir, 'room-snapshot.json');
});
afterEach(() => {
  for (const e of state.disconnectTimers.values()) { clearTimeout(e.timeout); clearInterval(e.countdown); }
  state.disconnectTimers.clear();
  freshProcess();
  for (const s of [...state._userSockets.values()].flatMap((x) => [...x])) state.untrackSocket(s);
  jest.clearAllTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('codec', () => {
  test('Set / Map / nested round-trip through JSON', () => {
    const v = { s: new Set(['x', 'y']), m: new Map([['k', { n: 1, z: new Set([2]) }]]), a: [1, null, 'q'], u: undefined };
    const back = codec.decode(JSON.parse(JSON.stringify(codec.encode(v))));
    expect(back.s).toEqual(new Set(['x', 'y']));
    expect(back.m.get('k').z).toEqual(new Set([2]));
    expect(back.a).toEqual([1, null, 'q']);
    expect('u' in back).toBe(false);
  });

  test.each([
    ['a function', { f: () => 1 }],
    ['a Timeout', { t: setTimeout(() => {}, 1) }],
    ['a class instance', { c: new TimerManager({ roomId: 'x', mode: 'per_game', seconds: 1 }) }],
    ['a Date', { d: new Date() }],
  ])('refuses %s (a half-restored room is worse than none)', (_l, v) => {
    expect(() => codec.encode(v)).toThrow(/room-snapshot/);
  });
});

describe('engine: a restored game continues exactly like the original', () => {
  test('freestyle mid-game: same gameId, every field, same future (incl. a pending draw offer and the win)', () => {
    const g = freestyle();
    g.ranked = true;
    for (const [u, x, y] of [[P1, 7, 7], [P2, 0, 0], [P1, 7, 8], [P2, 0, 1]]) g.makeMove(u, x, y);
    g.offerDraw(P1);
    const r = roundtrip(g);
    expect(r).toBeInstanceOf(GameEngine);
    expect(r.gameId).toBe(g.gameId);
    expect(r.actedBy).toEqual(new Set([P1, P2]));
    expect(fields(r)).toBe(fields(g));
    for (const e of [g, r]) {
      e.declineDraw(P2);
      e.makeMove(P1, 7, 9); e.makeMove(P2, 0, 2); e.makeMove(P1, 7, 10); e.makeMove(P2, 0, 3);
      expect(e.makeMove(P1, 7, 11).won).toBe(true);
    }
    expect(fields(r)).toBe(fields(g));
    expect(r.serialize()).toEqual(g.serialize());
  });

  test('portal map is rebuilt from the saved portals', () => {
    const g = freestyle({ portals: [{ a: { x: 0, y: 14 }, b: { x: 14, y: 0 } }] });
    const r = roundtrip(g);
    expect(r._portalMap).toEqual(g._portalMap);
  });

  test('Swap2 mid-opening (p2 choice pending): same phase, same future', () => {
    const g = freestyle({ ruleSwap2: true, players: [{ userId: P1, displayName: 'A', color: null }, { userId: P2, displayName: 'B', color: null }] });
    g.placeOpeningStone(P1, 1, 1); g.placeOpeningStone(P1, 2, 2); g.placeOpeningStone(P1, 3, 3);
    const r = roundtrip(g);
    expect(fields(r)).toBe(fields(g));
    for (const e of [g, r]) {
      expect(e.openingPhase).toBe('p2choice');
      expect(e.swap2Choice(P2, 'black').error).toBeUndefined();
    }
    expect(fields(r)).toBe(fields(g));
  });

  test('Renju Taraguchi-10 mid-opening and a pending undo: same future', () => {
    const mk = () => new GameEngine({
      roomId: 'r', boardSize: 15, walls: [], portals: [], firstMoveZones: [], winningRule: 'renju', openingRule: 'taraguchi10',
      players: [{ userId: P1, displayName: 'A', color: null }, { userId: P2, displayName: 'B', color: null }],
    });
    const g = mk();
    expect(g.placeOpeningStone(g.currentTurn, 7, 7).error).toBeUndefined();
    expect(g.swap2Choice(g.currentTurn, 'stay').error).toBeUndefined();
    expect(g.placeOpeningStone(g.currentTurn, 8, 6).error).toBeUndefined();
    g.requestUndo(g.currentTurn === P1 ? P2 : P1);
    const r = roundtrip(g);
    expect(fields(r)).toBe(fields(g));
    for (const e of [g, r]) {
      const target = e.undoOffer ? e.players.find((p) => p.userId !== e.undoOffer.from).userId : null;
      if (target) e.acceptUndo(target);
      e.placeOpeningStone(e.currentTurn, 8, 6);
      e.swap2Choice(e.currentTurn, 'swap');
      e.placeOpeningStone(e.currentTurn, 9, 7);
    }
    expect(fields(r)).toBe(fields(g));
    expect(r.serialize()).toEqual(g.serialize());
  });
});

describe('snapshot file', () => {
  test('takeSnapshotFile: missing / unparseable / stale / other version → null, and the file is always deleted', () => {
    const now = Date.now();
    expect(codec.takeSnapshotFile(file, { now, ttlMs: TTL }).reason).toBe('none');
    fs.writeFileSync(file, '{oops');
    expect(codec.takeSnapshotFile(file, { now, ttlMs: TTL }).reason).toBe('unparseable');
    expect(fs.existsSync(file)).toBe(false);
    codec.writeSnapshotFile(file, { v: codec.VERSION, savedAt: now - TTL - 1, rooms: [] });
    expect(codec.takeSnapshotFile(file, { now, ttlMs: TTL }).reason).toBe('stale');
    codec.writeSnapshotFile(file, { v: 999, savedAt: now, rooms: [] });
    expect(codec.takeSnapshotFile(file, { now, ttlMs: TTL }).reason).toBe('version');
    codec.writeSnapshotFile(file, { v: codec.VERSION, savedAt: now - TTL, rooms: [] });
    const ok = codec.takeSnapshotFile(file, { now, ttlMs: TTL });
    expect(ok.reason).toBe('ok');
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.existsSync(file + '.tmp')).toBe(false);
  });
});

describe('drain → restart → restore', () => {
  function drainAndRestart(io, { gapMs = 6_000 } = {}) {
    const saved = drain.drainForShutdown(io, { file });
    freshProcess();
    jest.advanceTimersByTime(gapMs);
    const io2 = makeIo();
    const restored = drain.restoreOnBoot(io2, { file, ttlMs: TTL, rejoinMs: REJOIN });
    return { saved, io2, restored };
  }

  test('saves ongoing games only, stops every clock, tells clients, runs once', () => {
    const io = makeIo();
    const { room, timer } = setupRoom();
    const waiting = roomManager.createRoom({ userId: 'w', displayName: 'W', isGuest: false }, {}).room;
    expect(drain.drainForShutdown(io, { file })).toBe(1);
    expect(timer.getSync().running).toBe(false);
    expect(state.drainState.draining).toBe(true);
    // Only the saved room is promised a resume; the waiting room's members get the ordinary banner.
    expect(events(io, 'server:restarting')).toEqual([{ to: room.roomId, event: 'server:restarting', data: expect.objectContaining({ code: 'SERVER_RESTARTING' }) }]);
    const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(snap.rooms.map((e) => e.room.roomId)).toEqual([room.roomId]);
    expect(snap.rooms.map((e) => e.room.roomId)).not.toContain(waiting.roomId);
    expect(drain.drainForShutdown(io, { file })).toBeNull(); // SIGINT after SIGTERM
  });

  test('a room holding something unencodable is skipped, the others are still saved', () => {
    const io = makeIo();
    const good = setupRoom();
    const badRoom = roomManager.createRoom({ userId: 'c', displayName: 'C', isGuest: false }, {}).room;
    badRoom.gameState = freestyle({ roomId: badRoom.roomId });
    badRoom.gameState.weird = setTimeout(() => {}, 1000);
    expect(drain.drainForShutdown(io, { file })).toBe(1);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).rooms.map((e) => e.room.roomId)).toEqual([good.room.roomId]);
  });

  test('sockets dropping while draining start no grace / absence and emit nothing to the room', () => {
    const io = makeIo();
    const { room } = setupRoom({ ranked: true });
    drain.drainForShutdown(io, { file });
    DisconnectHandler.handleDisconnect(io, makeSocket('a'));
    expect(state.disconnectTimers.size).toBe(0);
    expect(io.log.filter((e) => e.to === room.roomId && e.event !== 'server:restarting')).toHaveLength(0);
    expect(room.users.get('a').presence).not.toBe('disconnected');
  });

  test('restore: same room id and game, every member back as disconnected, move-ack cache kept, clock lost no time', () => {
    const io = makeIo();
    const { room, engine, timer } = setupRoom({ moves: 3 }); // b to move
    jest.advanceTimersByTime(5_000); // b thinks 5 s
    const before = { black: timer.black, white: timer.white };
    expect(before).toEqual({ black: 600, white: 595 });
    const { saved, io2, restored } = drainAndRestart(io, { gapMs: 8_000 });
    expect(saved).toBe(1);
    expect(fs.existsSync(file)).toBe(false); // read once
    expect(restored).toHaveLength(1);
    const r = roomManager.getRoom(room.roomId);
    expect(r).toBe(restored[0]);
    expect(r).not.toBe(room);
    expect(r.gameState.gameId).toBe(engine.gameId);
    expect(r.gameState.moveCount).toBe(3);
    expect(r.state).toBe('playing');
    for (const id of ['a', 'b', 'v']) {
      expect(roomManager.getRoomByUser(id)).toBe(r); // reconnect → existingRoom branch → room:joined, not ROOM_GONE
      expect(r.users.get(id).presence).toBe('disconnected');
    }
    expect(r.users.get('a').slot).toBe(1);
    expect(r.memberIds).toEqual(new Set(['a', 'b', 'v']));
    expect(r._moveAcks.get('m1')).toEqual({ x: 7, y: 7, moveCount: 1 });
    const t2 = state.timerMap.get(room.roomId);
    expect(t2.getTimers()).toEqual(before); // the 8 s gap cost nobody
    expect(t2.getSync()).toMatchObject({ running: true, activeColor: 'white' });
    jest.advanceTimersByTime(3_000);
    expect(t2.getTimers()).toEqual({ black: 600, white: 592 });
    expect(io2.log.some((e) => e.event === 'timer:sync')).toBe(true);
  });

  test('a move after restore goes through the restored engine and its clock', () => {
    const io = makeIo();
    const { room } = setupRoom({ moves: 2 }); // a to move
    drainAndRestart(io);
    const r = roomManager.getRoom(room.roomId);
    expect(r.gameState.makeMove('a', 7, 8).error).toBeUndefined();
    expect(r.gameState.currentTurn).toBe('b');
  });

  test('timeout after restore ends the game through the normal path', () => {
    const io = makeIo();
    const { room } = setupRoom({ moves: 2, settings: { timerMode: 'per_game', timerSeconds: 20 } });
    jest.advanceTimersByTime(15_000); // a has 5 s left
    const { io2 } = drainAndRestart(io, { gapMs: 10_000 });
    const g = roomManager.getRoom(room.roomId).gameState;
    expect(g.status).toBe('ongoing'); // the gap did not time a out
    state.trackSocket(makeSocket('a')); state.trackSocket(makeSocket('b'));
    jest.advanceTimersByTime(5_500);
    expect(g.status).toBe('finished');
    expect(g.result).toMatchObject({ winner: 'b' });
    expect(events(io2, 'game:ended')).toHaveLength(1);
  });

  test.each([
    ['casual → grace (game:interrupted)', false, 'game:interrupted'],
    ['rated → absence (game:absent)', true, 'game:absent'],
  ])('rejoin window: %s for the player who never came back; the one who did is untouched', (_l, ranked, ev) => {
    const io = makeIo();
    const { room } = setupRoom({ moves: 2, ranked });
    const { io2 } = drainAndRestart(io);
    state.trackSocket(makeSocket('a')); // a reconnected
    jest.advanceTimersByTime(REJOIN - 1);
    expect(state.disconnectTimers.size).toBe(0);
    jest.advanceTimersByTime(1);
    expect([...state.disconnectTimers.keys()]).toEqual(['b']);
    expect(events(io2, ev).map((e) => e.data.playerId)).toEqual(['b']);
    expect(roomManager.getRoom(room.roomId).gameState.status).toBe('ongoing');
  });

  test('rejoin window does nothing once the restored game is over', () => {
    const io = makeIo();
    const { room } = setupRoom({ moves: 2 });
    drainAndRestart(io);
    const r = roomManager.getRoom(room.roomId);
    r.gameState.resign('a');
    jest.advanceTimersByTime(REJOIN);
    expect(state.disconnectTimers.size).toBe(0);
  });

  test('a snapshot older than the TTL restores nothing', () => {
    const io = makeIo();
    setupRoom();
    const { restored } = drainAndRestart(io, { gapMs: TTL + 1 });
    expect(restored).toEqual([]);
    expect(roomManager.rooms.size).toBe(0);
    expect(fs.existsSync(file)).toBe(false);
  });

  test('applying a snapshot twice is refused per room (id / users already taken)', () => {
    const io = makeIo();
    const { room } = setupRoom();
    drain.drainForShutdown(io, { file });
    const copy = fs.readFileSync(file);
    freshProcess();
    expect(drain.restoreOnBoot(makeIo(), { file, ttlMs: TTL, rejoinMs: REJOIN })).toHaveLength(1);
    fs.writeFileSync(file, copy);
    expect(drain.restoreOnBoot(makeIo(), { file, ttlMs: TTL, rejoinMs: REJOIN })).toHaveLength(0);
    expect(roomManager.rooms.size).toBe(1);
    expect(roomManager.getRoom(room.roomId)).toBeDefined();
  });

  test('a grace / absence running at SIGTERM cannot end (save, rate) the saved game in the dying process', () => {
    const io = makeIo();
    setupRoom({ moves: 2, ranked: true }); // a to move
    state.sessions.set('a', makeSocket('a'));
    state.sessions.delete('a');
    DisconnectHandler.handleDisconnect(io, makeSocket('a')); // rated absence on a's own turn
    expect(state.disconnectTimers.has('a')).toBe(true);
    drain.drainForShutdown(io, { file });
    expect(state.disconnectTimers.size).toBe(0);
    jest.advanceTimersByTime(10 * 60_000);
    expect(database.saveGame).not.toHaveBeenCalled();
  });

  describe('games started by the real startGame are saved and play on', () => {
    function realGame({ ranked = true, series = false, matchmade = false } = {}) {
      const io = makeIo();
      const settings = { timerMode: 'per_game', timerSeconds: 600, ranked };
      const room = roomManager.createRoom({ userId: 'a', displayName: 'A', isGuest: false }, settings).room;
      roomManager.joinRoom({ userId: 'b', displayName: 'B', isGuest: false }, room.roomId);
      roomManager.sitDown('a', 1);
      roomManager.sitDown('b', 2);
      if (series) room.series = ChallengeSeries.create({ players: ['a', 'b'], total: 3, stake: 'swap', rated: true, category: 'freestyle' });
      if (matchmade) Object.assign(room, { matchmade: true, matchMax: 3, matchGames: 0, matchPlayers: ['a', 'b'] });
      startGame(io, room);
      const g = room.gameState;
      const first = g.currentTurn;
      expect(g.makeMove(first, 7, 7).error).toBeUndefined();
      return { io, room, g, first };
    }
    test.each([
      ['ranked', {}],
      ['ranked challenge series', { series: true }],
      ['matchmade', { matchmade: true }],
      ['casual', { ranked: false }],
    ])('%s', (_l, opts) => {
      const logger = require('../utils/logger');
      logger.error.mockClear();
      const { io, room, g, first } = realGame(opts);
      expect(drain.drainForShutdown(io, { file })).toBe(1);
      expect(logger.error).not.toHaveBeenCalled(); // no "[Drain] room … not saved"
      freshProcess();
      const [r] = drain.restoreOnBoot(makeIo(), { file, ttlMs: TTL, rejoinMs: REJOIN });
      expect(r.roomId).toBe(room.roomId);
      expect(r.gameState.gameId).toBe(g.gameId);
      expect(r.gameState.ranked).toBe(g.ranked);
      expect(!!r.series).toBe(!!opts.series);
      expect(!!r.matchmade).toBe(!!opts.matchmade);
      const second = r.gameState.players.find((p) => p.userId !== first).userId;
      expect(r.gameState.makeMove(second, 8, 8).error).toBeUndefined();
    });
  });
});
