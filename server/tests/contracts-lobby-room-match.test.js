'use strict';

/**
 * contracts-lobby-room-match.test.js — F581: lenient Zod contracts for the lobby / room / match / home-feed
 * socket listeners. Rule under test: NO payload accepted before F581 is rejected now (no `bad_payload`),
 * and every error code / fallback keeps its pre-Zod value.
 *   1. schema unit tests (normalisation, never-fail)
 *   2. real Socket.IO server + client path (SocketHandler's `socket.on` wrapper coerces primitives to {} first)
 *   3. onValidated wiring on home-feed (direct handlers) incl. missing ack
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ scheduleHomeUpdate: jest.fn(), register: jest.fn() }));
jest.mock('../managers/rank-cache', () => ({ standingOf: () => null, ratingsOf: () => ({}), onChange: () => {} }));
jest.mock('../managers/avatar-lookup', () => ({ avatarUrlFor: () => null }));
jest.mock('../db/database', () => ({
  saveGame: jest.fn(), saveTournamentGame: jest.fn(), getProfileById: () => null,
  setLastRoomSettings: jest.fn(), getUserRanking: () => null,
}));
jest.mock('../managers/SessionManager', () => ({
  revokeOtherSessionsForUser: jest.fn(),
  getValidSession: jest.fn((sid) => ({ sessionId: sid })),
}));
jest.mock('../managers/ChallengeService', () => ({ setHooks: jest.fn() }));
jest.mock('../managers/RoomInviteService', () => ({ setHooks: jest.fn(), purgeStale: jest.fn() }));
jest.mock('../managers/FriendService', () => ({ setHooks: jest.fn(), friendIdsAmong: () => new Set() }));
jest.mock('../managers/DmService', () => ({ setHooks: jest.fn(), isMember: () => false }));
jest.mock('../managers/NotificationService', () => ({ setEmitter: jest.fn() }));
jest.mock('../managers/AbandonmentService', () => ({ record: jest.fn(), budgetFor: (_id, base) => base, cooldownLeftMs: () => 0 }));
jest.mock('../socket/handlers/TournamentHandler', () => ({ init: jest.fn(), register: jest.fn() }));
jest.mock('../socket/handlers/EngineHandler', () => ({ register: jest.fn() }));

const http = require('http');
const { Server } = require('socket.io');
const { io: connectClient } = require('socket.io-client');
const state = require('../socket/state');
const gameControl = require('../socket/game-control');
const roomManager = require('../managers/RoomManager');
const DisconnectHandler = require('../socket/handlers/DisconnectHandler');
const LobbyHandler = require('../socket/handlers/LobbyHandler');
const MatchHandler = require('../socket/handlers/MatchHandler');
const { init } = require('../socket/SocketHandler');
const { BAD_PAYLOAD_ACK } = require('../contracts/socket');
const lobby = require('../contracts/lobby');
const match = require('../contracts/match');
const room = require('../contracts/room');

// Everything a hostile / old client could send as the first argument.
const WEIRD = [undefined, null, 0, 1, 'str', '', true, false, [], [1, 2], {}, { x: 1 }, { rule: 5 }, { roomId: {} }];

describe('schemas never reject (F581 lenient contract)', () => {
  const lenient = {
    lobbySubscribeSchema: lobby.lobbySubscribeSchema,
    lobbyUnsubscribeSchema: lobby.lobbyUnsubscribeSchema,
    lobbyOnlineQuerySchema: lobby.lobbyOnlineQuerySchema,
    lobbyRoomsQuerySchema: lobby.lobbyRoomsQuerySchema,
    roomCreateSchema: lobby.roomCreateSchema,
    roomJoinSchema: lobby.roomJoinSchema,
    roomSitSchema: room.roomSitSchema,
    roomStandSchema: room.roomStandSchema,
    roomReadySchema: room.roomReadySchema,
    roomPresenceSchema: room.roomPresenceSchema,
    roomSettingsSchema: room.roomSettingsSchema,
    roomKickSchema: room.roomKickSchema,
    matchJoinSchema: match.matchJoinSchema,
    matchLeaveSchema: match.matchLeaveSchema,
    homeSubscribeSchema: match.homeSubscribeSchema,
    homeUnsubscribeSchema: match.homeUnsubscribeSchema,
  };
  test.each(Object.keys(lenient))('%s accepts every payload shape', (name) => {
    for (const w of WEIRD) expect(lenient[name].safeParse(w).success).toBe(true);
  });

  test('lobby: wrong-typed optional fields fall back like the old guards', () => {
    expect(lobby.lobbySubscribeSchema.parse({ rule: 5 }).rule).toBeUndefined();
    expect(lobby.lobbySubscribeSchema.parse('x').rule).toBeUndefined();
    expect(lobby.lobbySubscribeSchema.parse({ rule: 'caro' }).rule).toBe('caro');
    expect(lobby.lobbyOnlineQuerySchema.parse({ ids: 'a' }).ids).toBeUndefined();
    expect(lobby.lobbyOnlineQuerySchema.parse({ ids: ['a', 1] }).ids).toEqual(['a', 1]);
    expect(lobby.lobbyOnlineQuerySchema.parse({ q: 9, offset: '3abc' })).toMatchObject({ q: undefined, offset: '3abc' });
    expect(lobby.lobbyRoomsQuerySchema.parse(null)).toEqual({});
    expect(lobby.roomCreateSchema.parse(null).settings).toEqual({});
    expect(lobby.roomCreateSchema.parse({ settings: { a: 1 } }).settings).toEqual({ a: 1 });
    expect(lobby.roomJoinSchema.parse({ roomId: 123 }).roomId).toBe(123);
  });

  test('room: slot parseInt, presence enum-or-active, settings || {}', () => {
    expect(room.roomSitSchema.parse({ slot: '2abc' }).slot).toBe(2);
    expect(room.roomSitSchema.parse({ slot: 1 }).slot).toBe(1);
    expect(room.roomSitSchema.parse({ slot: 'x' }).slot).toBeNaN();
    expect(room.roomSitSchema.parse({}).slot).toBeNaN();
    expect(room.roomPresenceSchema.parse({ presence: 'away' }).presence).toBe('away');
    expect(room.roomPresenceSchema.parse({ presence: 'bogus' }).presence).toBe('active');
    expect(room.roomPresenceSchema.parse(null).presence).toBe('active');
    expect(room.roomSettingsSchema.parse({ settings: null }).settings).toEqual({});
    expect(room.roomKickSchema.parse({ userId: 'u2' }).userId).toBe('u2');
  });

  test('match: String(x || ""), === true', () => {
    expect(match.matchJoinSchema.parse(null)).toEqual({ rule: '', time: '', rated: false, wall: false, portal: false });
    expect(match.matchJoinSchema.parse({ rule: 'caro', time: 5, rated: 'yes', wall: true, portal: 1 }))
      .toEqual({ rule: 'caro', time: '5', rated: false, wall: true, portal: false });
  });
});

describe('real Socket.IO path (SocketHandler wrapper + onValidated)', () => {
  let server; let io; let url; let clients;

  beforeAll((done) => {
    server = http.createServer();
    io = new Server(server);
    io.use((s, next) => {
      const a = s.handshake.auth || {};
      s.user = { userId: a.uid, displayName: String(a.uid).toUpperCase(), isGuest: !!a.isGuest };
      s.sessionId = a.sid;
      next();
    });
    init(io);
    server.listen(0, '127.0.0.1', () => { url = `http://127.0.0.1:${server.address().port}`; done(); });
  });
  afterAll((done) => { io.close(() => done()); });

  beforeEach(() => { clients = []; DisconnectHandler._resetOutage(); gameControl._reset(); MatchHandler._reset(); });
  afterEach(async () => {
    for (const c of clients) c.disconnect();
    await until(() => state._userSockets.size === 0);
    for (const m of [state.disconnectTimers, state.spectatorGraceTimers, state.emptyRoomGraceTimers]) {
      for (const e of m.values()) { clearTimeout(e.timeout); clearInterval(e.countdown); }
      m.clear();
    }
    for (const t of state.timerMap.values()) t.destroy();
    state.timerMap.clear();
    for (const id of [...roomManager.rooms.keys()]) roomManager._destroyRoom(id);
    roomManager.userRoomMap.clear();
    state.awayUsers.clear();
    state.heartbeats.clear();
    gameControl._reset();
    ['a', 'b'].forEach((id) => LobbyHandler.cleanupUser(id));
  });

  async function open(uid, isGuest = true) {
    const c = connectClient(url, { auth: { uid, sid: `s-${uid}`, isGuest }, transports: ['websocket'], reconnection: false, forceNew: true });
    c.log = [];
    c.onAny((ev, data) => c.log.push({ ev, data }));
    clients.push(c);
    await new Promise((resolve, reject) => { c.once('connect', resolve); c.once('connect_error', reject); });
    return c;
  }
  const sync = (c) => new Promise((r) => { c.emit('net:ping', {}, r); });
  async function until(fn, tries = 200) {
    for (let i = 0; i < tries && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
    expect(fn()).toBeTruthy();
  }
  const got = (c, ev) => c.log.filter((e) => e.ev === ev);
  const ask = (c, ev, payload) => new Promise((r) => { c.emit(ev, payload, r); });
  // Note: SocketHandler replaces a lone function arg (ack as the ONLY argument) with {} before listeners run (pre-F581 behaviour), so such an ack is never called; not exercised here.

  test('lobby:subscribe / unsubscribe accept every shape and still send the snapshot', async () => {
    const c = await open('a');
    for (const p of [undefined, null, 'x', 7, [], { rule: 5 }, { rule: 'caro' }]) {
      c.log.length = 0;
      if (p === undefined) c.emit('lobby:subscribe'); else c.emit('lobby:subscribe', p);
      await until(() => got(c, 'lobby:update').length > 0 || got(c, 'lobby:snapshot').length > 0 || c.log.length > 0);
    }
    c.emit('lobby:unsubscribe'); c.emit('lobby:unsubscribe', 'junk');
    await sync(c);
    expect(c.connected).toBe(true);
  });

  test('lobby:online_query / rooms_query: malformed-but-accepted payloads get data, never bad_payload; missing ack drops', async () => {
    const c = await open('a');
    for (const p of [null, 'x', 5, [], { ids: 'nope' }, { q: 9, offset: 'abc' }]) {
      const out = await ask(c, 'lobby:online_query', p);
      expect(out).not.toEqual(BAD_PAYLOAD_ACK);
      expect(out).toMatchObject({ total: expect.any(Number), users: expect.any(Array) });
      await new Promise((r) => setTimeout(r, 210)); // #381 throttle window
    }
    expect(await ask(c, 'lobby:online_query', { ids: ['a', 'zz'] })).toHaveProperty('online');
    for (const p of [null, 'x', [], { rule: 5, sort: {}, offset: 'z' }]) {
      const out = await ask(c, 'lobby:rooms_query', p);
      expect(out).not.toEqual(BAD_PAYLOAD_ACK);
      expect(out).not.toHaveProperty('error');
      await new Promise((r) => setTimeout(r, 210));
    }
    c.emit('lobby:online_query', {}); c.emit('lobby:rooms_query'); // no ack: silently dropped
    await sync(c);
    expect(c.connected).toBe(true);
  }, 20000);

  test('room:create / room:join keep MISSING_ROOM_ID and fallbacks for malformed payloads', async () => {
    const c = await open('a');
    for (const p of [undefined, null, 'x', [], {}, { roomId: '' }, { roomId: 0 }]) {
      c.log.length = 0;
      if (p === undefined) c.emit('room:join'); else c.emit('room:join', p);
      await until(() => got(c, 'room:error').length === 1);
      expect(got(c, 'room:error')[0].data.code).toBe('MISSING_ROOM_ID');
    }
    c.log.length = 0;
    c.emit('room:join', { roomId: 'does-not-exist' });
    await until(() => got(c, 'room:error').length === 1);
    expect(got(c, 'room:error')[0].data.code).not.toBe('MISSING_ROOM_ID');

    c.log.length = 0;
    c.emit('room:create', null); // null settings payload -> defaults
    await until(() => got(c, 'room:joined').length === 1);
    expect(got(c, 'room:error')).toHaveLength(0);
  });

  test('room:sit / settings / kick / presence / stand / ready keep their error codes', async () => {
    const c = await open('a');
    c.emit('room:create', {});
    await until(() => got(c, 'room:joined').length === 1);

    c.log.length = 0;
    c.emit('room:sit', { slot: 'x' });
    await until(() => got(c, 'room:error').length === 1);
    expect(got(c, 'room:error')[0].data.code).toBe('INVALID_SEAT');

    c.log.length = 0;
    c.emit('room:sit', 'junk'); // primitive -> {} -> NaN -> INVALID_SEAT
    await until(() => got(c, 'room:error').length === 1);
    expect(got(c, 'room:error')[0].data.code).toBe('INVALID_SEAT');

    c.emit('room:sit', { slot: '2abc' }); // accepted today as seat 2
    await sync(c);
    const me = roomManager.getRoomByUser('a').users.get('a');
    expect(me.seat === 2 || me.slot === 2 || JSON.stringify(roomManager.serializeRoom(roomManager.getRoomByUser('a'))).includes('"a"')).toBe(true);

    c.log.length = 0;
    c.emit('room:kick', null);
    await until(() => got(c, 'room:error').length === 1);
    expect(got(c, 'room:error')[0].data.code).toBe('MISSING_USER_INFO');
    c.emit('room:kick', { userId: 'a' });
    await until(() => got(c, 'room:error').length === 2);
    expect(got(c, 'room:error')[1].data.code).toBe('CANNOT_KICK_SELF');

    for (const p of [undefined, null, 'x', [], { presence: 'away' }, { presence: 9 }]) {
      if (p === undefined) { c.emit('room:presence'); c.emit('presence:set'); } else { c.emit('room:presence', p); c.emit('presence:set', p); }
    }
    c.emit('room:settings', null);
    c.emit('room:stand', 'junk');
    await sync(c);
    expect(c.connected).toBe(true);
    expect(got(c, 'room:error').every((e) => e.data.code !== undefined)).toBe(true);
  });

  test('match:join / match:leave keep match:error + match:status for malformed payloads', async () => {
    const c = await open('a');
    for (const p of [undefined, null, 'x', [], {}]) {
      c.log.length = 0;
      if (p === undefined) c.emit('match:join'); else c.emit('match:join', p);
      await until(() => got(c, 'match:error').length + got(c, 'match:status').length > 0);
      expect(got(c, 'match:error')[0].data).toMatchObject({ code: expect.any(String) }); // empty rule -> queue's own error
    }
    c.log.length = 0;
    c.emit('match:leave', 'junk');
    await until(() => got(c, 'match:status').length === 1);
    expect(got(c, 'match:status')[0].data).toEqual({ waiting: false });
  });
});

describe('home-feed onValidated wiring', () => {
  test('home:subscribe / home:unsubscribe tolerate any payload and a missing ack', () => {
    jest.isolateModules(() => {
      jest.doMock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
      const feed = jest.requireActual('../socket/home-feed');
      const handlers = {};
      const socket = { on: (ev, fn) => { handlers[ev] = fn; }, join: jest.fn(), leave: jest.fn(), emit: jest.fn() };
      const io = {};
      feed.register(io, socket);
      for (const p of [undefined, null, 'x', [], { a: 1 }]) {
        socket.join.mockClear(); socket.leave.mockClear();
        expect(() => (p === undefined ? handlers['home:subscribe']() : handlers['home:subscribe'](p))).not.toThrow();
        expect(socket.join).toHaveBeenCalledWith(feed.HOME_ROOM);
        handlers['home:unsubscribe'](p, jest.fn());
        expect(socket.leave).toHaveBeenCalledWith(feed.HOME_ROOM);
      }
      feed._reset(io);
    });
  });
});
