'use strict';

/**
 * room-attachment.test.js — F572: a player is present in a game only through a socket that shows that room.
 * Real socket.io server + clients and the real SocketHandler, so the order of eviction, disconnect and connect
 * is the library's, not a mock's. DB and ratings stubbed. Tournament twin: TournamentMatchHandler.test.js.
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ scheduleHomeUpdate: jest.fn(), register: jest.fn() }));
jest.mock('../managers/rank-cache', () => ({ standingOf: () => null, ratingsOf: () => ({}), onChange: () => {} }));
jest.mock('../managers/avatar-lookup', () => ({ avatarUrlFor: () => null }));
jest.mock('../db/database', () => ({ saveGame: jest.fn(), getProfileById: () => null }));
jest.mock('../managers/SessionManager', () => ({ revokeOtherSessionsForUser: jest.fn() }));
jest.mock('../managers/ChallengeService', () => ({ setHooks: jest.fn() }));
jest.mock('../managers/RoomInviteService', () => ({ setHooks: jest.fn(), purgeStale: jest.fn() }));
jest.mock('../managers/FriendService', () => ({ setHooks: jest.fn() }));
jest.mock('../managers/DmService', () => ({ setHooks: jest.fn() }));
jest.mock('../managers/NotificationService', () => ({ setEmitter: jest.fn() }));
jest.mock('../managers/AbandonmentService', () => ({ record: jest.fn(), budgetFor: (id, base) => base }));
jest.mock('../managers/RatingService', () => ({ ...jest.requireActual('../managers/RatingService'), recordGame: jest.fn(() => true) }));
jest.mock('../socket/handlers/TournamentHandler', () => ({ init: jest.fn(), register: jest.fn() }));
jest.mock('../socket/handlers/EngineHandler', () => ({ register: jest.fn() }));

const http = require('http');
const { Server } = require('socket.io');
const { io: connectClient } = require('socket.io-client');
const state = require('../socket/state');
const roomManager = require('../managers/RoomManager');
const { GameEngine } = require('../managers/GameEngine');
const TimerManager = require('../managers/TimerManager');
const DisconnectHandler = require('../socket/handlers/DisconnectHandler');
const { init } = require('../socket/SocketHandler');

let server; let io; let url; let clients; let room; let timer;

beforeAll((done) => {
  server = http.createServer();
  io = new Server(server);
  io.use((s, next) => { s.ticketVerified = true; s.user = { userId: s.handshake.auth.uid, displayName: s.handshake.auth.uid.toUpperCase(), isGuest: false }; next(); });
  init(io);
  server.listen(0, '127.0.0.1', () => { url = `http://127.0.0.1:${server.address().port}`; done(); });
});
afterAll((done) => { io.close(() => done()); });

/** A page: connected client with its received events in `log`. */
async function page(uid, auth) {
  const c = connectClient(url, { auth: { uid, ...auth }, transports: ['websocket'], reconnection: false, forceNew: true });
  c.log = [];
  c.onAny((ev, data) => c.log.push({ ev, data }));
  clients.push(c);
  await new Promise((resolve, reject) => { c.on('connect', resolve); c.on('connect_error', reject); });
  await sync(c);
  return c;
}
/** Everything the server did for this client so far has arrived. */
const sync = (c) => new Promise((r) => { c.emit('net:ping', {}, r); });
const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 5)); expect(fn()).toBeTruthy(); };
const got = (c, ev) => c.log.filter((e) => e.ev === ev);
const absences = (c) => got(c, 'game:absent').length + got(c, 'game:interrupted').length;
const inRoom = () => ({ roomPage: true, roomId: room.roomId });

function newRoom({ ranked = false, playing = true } = {}) {
  room = roomManager.createRoom({ userId: 'a', displayName: 'A', isGuest: false }, { timerMode: 'per_game', timerSeconds: 600 }).room;
  roomManager.joinRoom({ userId: 'b', displayName: 'B', isGuest: false }, room.roomId);
  roomManager.sitDown('a', 1);
  roomManager.sitDown('b', 2);
  if (!playing) return;
  const engine = new GameEngine({
    roomId: room.roomId, boardSize: 15, winningRule: 'freestyle',
    players: [{ userId: 'a', displayName: 'A', color: 'BLACK', isGuest: false }, { userId: 'b', displayName: 'B', color: 'WHITE', isGuest: false }],
  });
  engine.ranked = ranked;
  engine.makeMove('a', 7, 7); engine.makeMove('b', 8, 8);
  room.gameState = engine;
  room.state = 'playing';
  timer = new TimerManager({ roomId: room.roomId, mode: 'per_game', seconds: 600, blackPlayerId: 'a', whitePlayerId: 'b' });
  state.timerMap.set(room.roomId, timer);
  timer.start();
}

beforeEach(() => { clients = []; DisconnectHandler._resetOutage(); });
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
});

describe.each([['casual', false, 'game:interrupted'], ['rated', true, 'game:absent']])('%s game', (_mode, ranked, absentEvent) => {
  let a; let b;
  beforeEach(async () => {
    newRoom({ ranked });
    a = await page('a', inRoom());
    b = await page('b', inRoom());
  });

  test('the game socket closes while a lobby socket of the same player lives → absent', async () => {
    const lobby = await page('a', { roomPage: false }); // evicts the room page, as any second tab does until F573
    await until(() => !a.connected);
    await sync(b);
    expect(got(b, absentEvent)).toHaveLength(1);
    expect(state.disconnectTimers.get('a').roomId).toBe(room.roomId);
    expect(timer.getSync().running).toBe(ranked); // rated: the clock keeps running; casual: paused
    expect(got(lobby, 'room:joined')).toHaveLength(1); // lobby.js still goes back into the room
    const presence = room.users.get('a').presence;
    expect(presence).toBe('disconnected');

    // Its own presence report and its closing neither end nor restart the absence.
    const entry = state.disconnectTimers.get('a');
    lobby.emit('presence:set', { presence: 'active' });
    await sync(lobby);
    lobby.disconnect();
    await until(() => !state._userSockets.has('a'));
    expect(state.disconnectTimers.get('a')).toBe(entry);
    expect(room.users.get('a').presence).toBe('disconnected');

    const back = await page('a', inRoom());
    await sync(b);
    expect(got(back, 'game:init')).toHaveLength(1);
    expect(got(b, 'game:resumed')).toHaveLength(1);
    expect(timer.getSync().running).toBe(true);
    expect(state.disconnectTimers.size).toBe(0);
  });

  test('the room page reconnecting over its own stale socket is never absent', async () => {
    await page('a', { ...inRoom(), reconnect: true });
    await until(() => !a.connected);
    await sync(b);
    expect(absences(b)).toBe(0);
    expect(state.disconnectTimers.size).toBe(0);
  });

  test.each([
    ['room page with no id yet', { roomPage: true }],
    ['old client (no page flag)', {}],
  ])('%s replacing the room page: no absence, as before', async (_c, auth) => {
    await page('a', auth);
    await until(() => !a.connected);
    await sync(b);
    expect(absences(b)).toBe(0);
  });

  test('detach → same absence, not an outage drop, no more room traffic; room:join resumes on the same socket', async () => {
    a.emit('room:detach');
    a.emit('room:detach'); // repeat: nothing
    await sync(a); await sync(b);
    expect(got(b, absentEvent)).toHaveLength(1);
    expect(room.users.get('a').presence).toBe('disconnected');
    expect(io.sockets.sockets.get(a.id).rooms.has(room.roomId)).toBe(false);

    a.emit('room:join', { roomId: room.roomId });
    await sync(a); await sync(b);
    expect(state.disconnectTimers.size).toBe(0);
    expect(got(b, 'game:resumed')).toHaveLength(1);
    expect(timer.getSync().running).toBe(true);
    expect(room.users.get('a').presence).toBe('active');
    expect(got(a, 'room:joined').pop().data.timerSync.running).toBe(true); // resumed before the payload was built
  });

  test('detached, then room:leave: immediate loss and no grace left to fire later', async () => {
    a.emit('room:detach');
    a.emit('room:leave');
    await sync(a); await sync(b);
    expect(got(b, 'game:ended').map((e) => e.data.result.winner)).toEqual(['b']);
    expect(state.disconnectTimers.has('a')).toBe(false);
    expect(roomManager.getRoomIdByUser('a')).toBeFalsy();
  });

  test('restart rejoin window (F525): a lobby socket does not count as back, the room page does', async () => {
    await page('a', { roomPage: false });
    await until(() => !a.connected);
    DisconnectHandler.dropGrace('a', room.roomId); // as after a restart: nothing pending yet
    expect(DisconnectHandler.enterRestoredAbsence(io, room, { userId: 'a', displayName: 'A' })).toBe(true);
    expect(DisconnectHandler.enterRestoredAbsence(io, room, { userId: 'b', displayName: 'B' })).toBe(false);
  });
});

test('detaching never opens the outage window; the same number of real drops does', async () => {
  newRoom();
  const tabs = [];
  for (let i = 0; i < 7; i++) {
    roomManager.joinRoom({ userId: `v${i}`, displayName: `V${i}`, isGuest: false }, room.roomId);
    tabs.push(await page(`v${i}`, inRoom()));
  }
  for (const t of tabs) { t.emit('room:detach'); await sync(t); }
  expect(room.users.get('v6').presence).toBe('disconnected');
  expect(DisconnectHandler.inOutage()).toBe(false);
  for (const t of tabs) t.disconnect();
  await until(() => state._userSockets.size === 0);
  expect(DisconnectHandler.inOutage()).toBe(true);
});

describe('seat and empty-room grace (no game running)', () => {
  test.each([
    ['seat', 'spectatorGraceTimers', true],
    ['empty room', 'emptyRoomGraceTimers', false],
  ])('%s grace: a lobby page neither cancels nor extends it, the room page ends it', async (_c, map, withOther) => {
    newRoom({ playing: false });
    if (withOther) await page('b', inRoom()); else roomManager.leaveRoom('b');
    const a = await page('a', inRoom());
    a.emit('room:detach');
    await sync(a);
    const entry = state[map].get('a');
    expect(entry.roomId).toBe(room.roomId);

    const lobby = await page('a', { roomPage: false });
    expect(state[map].get('a')).toBe(entry);
    expect(room.users.get('a').presence).toBe('disconnected');
    lobby.disconnect();
    await until(() => !state._userSockets.has('a'));
    expect(state[map].get('a')).toBe(entry);

    await page('a', inRoom());
    expect(state[map].size).toBe(0);
    expect(room.users.get('a').presence).toBe('active');
  });
});

describe('F579 payload validation over real Socket.IO', () => {
  test('invalid payloads on room:detach / room:leave / room:take_control return bad_payload ack or drop safely', async () => {
    newRoom({ ranked: false, playing: true });
    const a = await page('a', inRoom());
    const b = await page('b', inRoom());

    const detachAck = await new Promise((resolve) => {
      a.emit('room:detach', { unexpected: 1 }, resolve);
    });
    expect(detachAck).toEqual({ ok: false, error: 'bad_payload' });
    expect(state.disconnectTimers.size).toBe(0);

    const takeControlAck = await new Promise((resolve) => {
      a.emit('room:take_control', { roomId: 12345 }, resolve);
    });
    expect(takeControlAck).toEqual({ ok: false, error: 'bad_payload' });

    // Missing-ack invalid emits drop cleanly without leaving the room or crashing.
    a.emit('room:leave', { unexpected: 1 });
    a.emit('room:take_control', { roomId: 12345 });
    await sync(a); await sync(b);
    expect(roomManager.getRoomIdByUser('a')).toBe(room.roomId);
    expect(got(b, 'game:ended')).toHaveLength(0);
  });
});

describe('F586: page:set follows an SPA route change', () => {
  const serverSock = (uid) => [...io.sockets.sockets.values()].find((s) => s.user.userId === uid);

  test('one socket, lobby → room → lobby: showsDm / isRoomPage follow; a bad page is ignored', async () => {
    const attachments = require('../socket/attachments');
    const c = await page('a', { page: 'lobby', roomPage: false });
    const s = serverSock('a');
    expect([attachments.showsDm(s), attachments.isRoomPage(s)]).toEqual([true, false]);
    c.emit('page:set', { page: 'room' }); await sync(c);
    expect([attachments.showsDm(s), attachments.isRoomPage(s)]).toEqual([false, true]);
    c.emit('page:set', { page: 'admin' }); await sync(c); // outside the allowlist: rejected by the contract
    expect(attachments.isRoomPage(s)).toBe(true);
    c.emit('page:set', { page: 'lobby' }); await sync(c);
    expect([attachments.showsDm(s), attachments.isRoomPage(s)]).toEqual([true, false]);
  });

  test('page:set does not move room presence (attach/detach decides that)', async () => {
    const attachments = require('../socket/attachments');
    newRoom({ playing: false });
    const c = await page('a', inRoom());
    const s = serverSock('a');
    c.emit('page:set', { page: 'lobby' }); await sync(c);
    expect(attachments.isInRoom(s, room.roomId)).toBe(true);
  });
});
