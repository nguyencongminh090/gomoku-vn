'use strict';

/**
 * multi-tab.test.js — F573: same-session multi-tab support (real Socket.IO server + clients).
 *
 * Covers every requirement & trap in docs/todo/F573-same-session-multi-tab.md:
 *   - Same sessionId (member & guest) → all tabs stay live up to MAX_SOCKETS_PER_SESSION (5); 6th refused (TOO_MANY_TABS)
 *   - Same-tab reconnect (matching clientId + reconnect:true) at 5/5 silently replaces only that tab and transfers control
 *   - Foreign sessionId → revokes other sessions & kicks ALL sockets of old session, even with forged auth.reconnect
 *   - Presence: away = ALL tabs away; offline = LAST tab gone; closing the only active tab while an away tab stays open flips to away
 *   - Room game control: 1 controlling tab per game, sibling view-only (NOT_CONTROLLING_TAB), takeover, non-forfeiting leave, auto-promote
 *   - No lobby-tab hijack on connect when another tab is already at the room; ChallengeService.onSeated picks 1 tab
 *   - DMs & notifications fan out to all tabs; DM non-preferred sibling gets silent:true; partner offline only after last tab
 *   - closeUserSockets (lock) & closeSessionSockets (logout) close ALL sockets
 *   - Shared flood window per sessionId & shared #528 event bucket per user across tabs
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ scheduleHomeUpdate: jest.fn(), register: jest.fn() }));
jest.mock('../managers/rank-cache', () => ({ standingOf: () => null, ratingsOf: () => ({}), onChange: () => {} }));
jest.mock('../managers/avatar-lookup', () => ({ avatarUrlFor: () => null }));
jest.mock('../db/database', () => ({ saveGame: jest.fn(), getProfileById: () => null }));

const mockSessionManager = { revokeOtherSessionsForUser: jest.fn() };
jest.mock('../managers/SessionManager', () => mockSessionManager);

const challengeHooks = {};
jest.mock('../managers/ChallengeService', () => ({
  setHooks: jest.fn((h) => Object.assign(challengeHooks, h)),
}));
jest.mock('../managers/RoomInviteService', () => ({ setHooks: jest.fn(), purgeStale: jest.fn() }));
jest.mock('../managers/FriendService', () => ({ setHooks: jest.fn(), friendIdsAmong: () => new Set() }));
jest.mock('../managers/DmService', () => ({ setHooks: jest.fn(), isMember: () => false }));
const notifEmitter = { fn: null };
jest.mock('../managers/NotificationService', () => ({
  setEmitter: jest.fn((fn) => { notifEmitter.fn = fn; }),
}));
jest.mock('../managers/AbandonmentService', () => ({ record: jest.fn(), budgetFor: (_id, base) => base, cooldownLeftMs: () => 0 }));
jest.mock('../managers/RatingService', () => ({ ...jest.requireActual('../managers/RatingService'), recordGame: jest.fn(() => true) }));
jest.mock('../socket/handlers/TournamentHandler', () => ({ init: jest.fn(), register: jest.fn() }));
jest.mock('../socket/handlers/EngineHandler', () => ({ register: jest.fn() }));

const http = require('http');
const { Server } = require('socket.io');
const { io: connectClient } = require('socket.io-client');
const config = require('../config');
const state = require('../socket/state');
const gameControl = require('../socket/game-control');
const roomManager = require('../managers/RoomManager');
const { GameEngine } = require('../managers/GameEngine');
const TimerManager = require('../managers/TimerManager');
const DisconnectHandler = require('../socket/handlers/DisconnectHandler');
const PrivateChatHandler = require('../socket/handlers/PrivateChatHandler');
const LobbyHandler = require('../socket/handlers/LobbyHandler');
const { init } = require('../socket/SocketHandler');
const { BUCKETS } = require('../socket/event-rate-limit');

let server; let io; let url; let clients;

beforeAll((done) => {
  server = http.createServer();
  io = new Server(server);
  io.use((s, next) => {
    const a = (s.handshake && s.handshake.auth) || {};
    s.user = {
      userId: a.uid,
      displayName: a.displayName || String(a.uid).toUpperCase(),
      isGuest: !!a.isGuest,
    };
    if (a.sid) s.sessionId = a.sid;
    next();
  });
  init(io);
  server.listen(0, '127.0.0.1', () => {
    url = `http://127.0.0.1:${server.address().port}`;
    done();
  });
});

afterAll((done) => { io.close(() => done()); });

async function openTab(uid, { sid = `sess-${uid}`, clientId = null, isGuest = false, ...rest } = {}) {
  const auth = { uid, sid, isGuest, ...rest };
  if (clientId) auth.clientId = clientId;
  const c = connectClient(url, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
  c.log = [];
  c.onAny((ev, data) => c.log.push({ ev, data }));
  clients.push(c);
  await new Promise((resolve, reject) => {
    c.once('connect', resolve);
    c.once('connect_error', reject);
  });
  return c;
}

const sync = (c) => new Promise((r) => { c.emit('net:ping', {}, r); });
const until = async (fn, tries = 200) => {
  for (let i = 0; i < tries && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(fn()).toBeTruthy();
};
const got = (c, ev) => c.log.filter((e) => e.ev === ev);

function makeLiveGameRoom(aId = 'a', bId = 'b') {
  const room = roomManager.createRoom({ userId: aId, displayName: 'A', isGuest: false }, { timerMode: 'per_game', timerSeconds: 600 }).room;
  roomManager.joinRoom({ userId: bId, displayName: 'B', isGuest: false }, room.roomId);
  roomManager.sitDown(aId, 1);
  roomManager.sitDown(bId, 2);
  const engine = new GameEngine({
    roomId: room.roomId, boardSize: 15, winningRule: 'freestyle',
    players: [
      { userId: aId, displayName: 'A', color: 'BLACK', isGuest: false },
      { userId: bId, displayName: 'B', color: 'WHITE', isGuest: false },
    ],
  });
  engine.ranked = false;
  room.gameState = engine;
  room.state = 'playing';
  const timer = new TimerManager({ roomId: room.roomId, mode: 'per_game', seconds: 600, blackPlayerId: aId, whitePlayerId: bId });
  state.timerMap.set(room.roomId, timer);
  timer.start();
  return { room, engine, timer };
}

beforeEach(() => {
  clients = [];
  jest.clearAllMocks();
  DisconnectHandler._resetOutage();
  gameControl._reset();
  config.PRIVATE_CHAT_ALLOW_GUESTS = true;
});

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
  ['a', 'b', 'c', 'guest_1'].forEach((id) => {
    PrivateChatHandler.cleanupUser(io, id);
    LobbyHandler.cleanupUser(id);
  });
});

describe('session admission, cap & eviction', () => {
  test('same sessionId (member & guest) keeps multiple tabs live without kicking', async () => {
    const m1 = await openTab('a', { sid: 'sess-a', clientId: 'tab-1' });
    const m2 = await openTab('a', { sid: 'sess-a', clientId: 'tab-2' });
    await sync(m1); await sync(m2);
    expect(m1.connected).toBe(true);
    expect(m2.connected).toBe(true);
    expect(got(m1, 'session:kicked')).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(2);
    expect(mockSessionManager.revokeOtherSessionsForUser).not.toHaveBeenCalled();

    // Two guest tabs of the same browser share one session cookie -> same sessionId + guest_ userId.
    const g1 = await openTab('guest_1', { sid: 'sess-g1', clientId: 'g-1', isGuest: true });
    const g2 = await openTab('guest_1', { sid: 'sess-g1', clientId: 'g-2', isGuest: true });
    await sync(g1); await sync(g2);
    expect(g1.connected).toBe(true);
    expect(g2.connected).toBe(true);
    expect(state.getActiveSockets('guest_1')).toHaveLength(2);
  });

  test('cap at MAX_SOCKETS_PER_SESSION (5): 6th tab gets session:tab_limit; same-tab reconnect at 5/5 succeeds', async () => {
    const tabs = [];
    for (let i = 1; i <= config.MAX_SOCKETS_PER_SESSION; i++) {
      const t = await openTab('a', { sid: 'sess-cap', clientId: `cid-${i}` });
      await sync(t);
      tabs.push(t);
    }
    expect(state.getActiveSockets('a')).toHaveLength(5);

    // 6th distinct tab is refused with TOO_MANY_TABS and disconnected; existing 5 stay live.
    const tab6 = await openTab('a', { sid: 'sess-cap', clientId: 'cid-6' });
    await until(() => !tab6.connected);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(1);
    expect(got(tab6, 'session:tab_limit')[0].data).toMatchObject({ code: 'TOO_MANY_TABS', limit: 5 });
    expect(tabs.every((t) => t.connected)).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(5);

    // Same-tab reconnect (matching clientId + reconnect:true) at 5/5 silently replaces only cid-1.
    const reconnected1 = await openTab('a', { sid: 'sess-cap', clientId: 'cid-1', reconnect: true });
    await until(() => !tabs[0].connected);
    await sync(reconnected1);
    expect(reconnected1.connected).toBe(true);
    expect(got(tabs[0], 'session:kicked')).toHaveLength(0);
    expect(got(reconnected1, 'session:tab_limit')).toHaveLength(0);
    expect(tabs.slice(1).every((t) => t.connected)).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('different sessionId revokes old session and kicks ALL sockets of old session (even if foreign forges auth.reconnect)', async () => {
    const t1 = await openTab('a', { sid: 'sess-device-A', clientId: 't1' });
    const t2 = await openTab('a', { sid: 'sess-device-A', clientId: 't2' });
    const t3 = await openTab('a', { sid: 'sess-device-A', clientId: 't3' });
    await Promise.all([sync(t1), sync(t2), sync(t3)]);

    // Device B connects with a different sessionId and tries to forge reconnect:true.
    const devB = await openTab('a', { sid: 'sess-device-B', clientId: 'b1', reconnect: true });
    await until(() => !t1.connected && !t2.connected && !t3.connected);
    await sync(devB);

    expect(mockSessionManager.revokeOtherSessionsForUser).toHaveBeenCalledWith('a', 'sess-device-B');
    for (const old of [t1, t2, t3]) {
      expect(got(old, 'session:kicked')).toHaveLength(1);
      expect(got(old, 'session:kicked')[0].data.code).toBe('SESSION_KICKED');
    }
    expect(devB.connected).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(1);
  });
});

describe('presence aggregation (away = all tabs away; offline = last tab gone)', () => {
  test('away only when ALL tabs are away; closing active tab while away tab stays flips to away without going offline', async () => {
    const t1 = await openTab('a', { sid: 'sess-a', clientId: 't1', roomPage: false });
    const t2 = await openTab('a', { sid: 'sess-a', clientId: 't2', roomPage: false });
    await sync(t1); await sync(t2);
    expect(state.isPresent('a')).toBe(true);
    expect(state.awayUsers.has('a')).toBe(false);

    // Tab 1 goes away, Tab 2 stays active → still present!
    t1.emit('presence:set', { presence: 'away' });
    await sync(t1);
    expect(state.awayUsers.has('a')).toBe(false);
    expect(state.isPresent('a')).toBe(true);

    // Tab 2 also goes away → now away!
    t2.emit('presence:set', { presence: 'away' });
    await sync(t2);
    expect(state.awayUsers.has('a')).toBe(true);
    expect(state.isPresent('a')).toBe(false);

    // Tab 2 returns active → present again!
    t2.emit('presence:set', { presence: 'active' });
    await sync(t2);
    expect(state.awayUsers.has('a')).toBe(false);
    expect(state.isPresent('a')).toBe(true);

    // Close the ONLY active tab (t2) while away tab (t1) stays open → flips to away, NOT offline!
    t2.disconnect();
    await until(() => state.getActiveSockets('a').length === 1);
    expect(state.hasActiveSocket('a')).toBe(true);
    expect(state.awayUsers.has('a')).toBe(true);
    expect(state.isPresent('a')).toBe(false);

    // Close the last tab (t1) → offline!
    t1.disconnect();
    await until(() => !state.hasActiveSocket('a'));
    expect(state.hasActiveSocket('a')).toBe(false);
    expect(state.awayUsers.has('a')).toBe(false);
  });
});

describe('one controlling tab per room game & no lobby hijack', () => {
  test('tab 1 plays, tab 2 is view-only (NOT_CONTROLLING_TAB), takeover transfers control, view-only leave does not forfeit, close promotes sibling', async () => {
    const { room, engine } = makeLiveGameRoom('a', 'b');
    const a1 = await openTab('a', { sid: 'sess-a', clientId: 'a1', roomPage: true, roomId: room.roomId });
    const a2 = await openTab('a', { sid: 'sess-a', clientId: 'a2', roomPage: true, roomId: room.roomId });
    const b1 = await openTab('b', { sid: 'sess-b', clientId: 'b1', roomPage: true, roomId: room.roomId });
    await Promise.all([sync(a1), sync(a2), sync(b1)]);

    // a1 is controlling, a2 is view-only.
    expect(got(a1, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: true });
    expect(got(a2, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: false });

    // Opening a 3rd tab on the LOBBY must NOT hijack it with room:joined or mark a away at the room.
    const aLobby = await openTab('a', { sid: 'sess-a', clientId: 'a-lobby', roomPage: false });
    await sync(aLobby);
    expect(got(aLobby, 'room:joined')).toHaveLength(0);
    aLobby.emit('presence:set', { presence: 'away' });
    await sync(aLobby);
    expect(room.users.get('a').presence).toBe('active');

    // View-only tab a2 cannot move, resign, offer draw, or request time (server-enforced).
    const moveAck2 = await new Promise((r) => a2.emit('game:move', { x: 7, y: 7, moveId: 'm1' }, r));
    expect(moveAck2).toMatchObject({ error: expect.any(String), code: 'NOT_CONTROLLING_TAB' });
    expect(engine.moveCount).toBe(0);

    a2.emit('game:resign');
    a2.emit('game:draw_offer');
    a2.emit('game:request_time');
    await sync(a2);
    expect(got(a2, 'game:error').map((e) => e.data.code)).toEqual(['NOT_CONTROLLING_TAB', 'NOT_CONTROLLING_TAB', 'NOT_CONTROLLING_TAB']);
    expect(engine.status).toBe('ongoing');

    // Takeover on a2 flips control: a1 becomes view-only, a2 becomes controller and CAN move.
    a1.log.length = 0; a2.log.length = 0;
    a2.emit('room:take_control', { roomId: room.roomId });
    await Promise.all([sync(a1), sync(a2)]);
    expect(got(a1, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: false });
    expect(got(a2, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: true });

    const moveAck1 = await new Promise((r) => a1.emit('game:move', { x: 7, y: 7, moveId: 'm2' }, r));
    expect(moveAck1).toMatchObject({ error: expect.any(String), code: 'NOT_CONTROLLING_TAB' });
    const moveAck2Ok = await new Promise((r) => a2.emit('game:move', { x: 7, y: 7, moveId: 'm3' }, r));
    expect(moveAck2Ok).toMatchObject({ ok: true });
    expect(engine.moveCount).toBe(1);

    // View-only tab a1 clicking Leave detaches ONLY a1 and emits room:left without forfeiting a2's game!
    a1.log.length = 0;
    a1.emit('room:leave');
    await sync(a1);
    expect(got(a1, 'room:left')).toHaveLength(1);
    expect(engine.status).toBe('ongoing');
    expect(room.users.has('a')).toBe(true);

    // Open a3 on the room, then close controlling tab a2 → a3 is auto-promoted without starting disconnect grace.
    const a3 = await openTab('a', { sid: 'sess-a', clientId: 'a3', roomPage: true, roomId: room.roomId });
    await sync(a3);
    expect(got(a3, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: false });
    a3.log.length = 0;
    a2.disconnect();
    await until(() => got(a3, 'room:control').length > 0);
    expect(got(a3, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: true });
    expect(state.disconnectTimers.size).toBe(0);
    expect(engine.status).toBe('ongoing');
  });

  test('same-tab reconnect preserves game control on the reconnected socket without flipping to sibling tab', async () => {
    const { room } = makeLiveGameRoom('a', 'b');
    const a1 = await openTab('a', { sid: 'sess-a', clientId: 'a1', roomPage: true, roomId: room.roomId });
    const a2 = await openTab('a', { sid: 'sess-a', clientId: 'a2', roomPage: true, roomId: room.roomId });
    await Promise.all([sync(a1), sync(a2)]);
    expect(got(a1, 'room:control').pop().data.controlling).toBe(true);
    expect(got(a2, 'room:control').pop().data.controlling).toBe(false);

    // Tab 1 reconnects with matching clientId + reconnect:true.
    const a1Re = await openTab('a', { sid: 'sess-a', clientId: 'a1', roomPage: true, roomId: room.roomId, reconnect: true });
    await until(() => !a1.connected);
    await sync(a1Re);
    expect(got(a1Re, 'room:control').pop().data).toEqual({ roomId: room.roomId, controlling: true });
    expect(state.disconnectTimers.size).toBe(0);
  });

  test('ChallengeService.onSeated redirects only ONE preferred tab, not every open tab', async () => {
    const room = roomManager.createRoom({ userId: 'a', displayName: 'A', isGuest: false }, {}).room;
    const a1 = await openTab('a', { sid: 'sess-a', clientId: 'a1', roomPage: false });
    const a2 = await openTab('a', { sid: 'sess-a', clientId: 'a2', roomPage: false });
    await Promise.all([sync(a1), sync(a2)]);
    a1.emit('presence:set', { presence: 'away' });
    await sync(a1);
    a1.log.length = 0; a2.log.length = 0;

    challengeHooks.onSeated(room, ['a']);
    await Promise.all([sync(a1), sync(a2)]);

    // a2 is the active/visible tab, so a2 gets room:joined and away tab a1 does not.
    expect(got(a2, 'room:joined')).toHaveLength(1);
    expect(got(a1, 'room:joined')).toHaveLength(0);
  });
});

describe('DMs, notifications, sound dedup, account lock & logout', () => {
  test('DMs & notifications reach all tabs; DM non-preferred sibling is marked silent:true; partner offline only after last tab', async () => {
    const a1 = await openTab('a', { sid: 'sess-a', clientId: 'a1', roomPage: false });
    const a2 = await openTab('a', { sid: 'sess-a', clientId: 'a2', roomPage: false });
    const b1 = await openTab('b', { sid: 'sess-b', clientId: 'b1', roomPage: false });
    const b2 = await openTab('b', { sid: 'sess-b', clientId: 'b2', roomPage: false });
    await Promise.all([sync(a1), sync(a2), sync(b1), sync(b2)]);

    // Mark b1 away so b2 is the preferred audible tab.
    b1.emit('presence:set', { presence: 'away' });
    await sync(b1);

    a1.emit('private_message:send', { toUserId: 'b', text: 'hello multi-tab' });
    await Promise.all([sync(a1), sync(a2), sync(b1), sync(b2)]);

    // Both recipient tabs received the DM; only b2 is audible, b1 is silent.
    expect(got(b2, 'private_message:receive')).toHaveLength(1);
    expect(got(b2, 'private_message:receive')[0].data.silent).toBeUndefined();
    expect(got(b1, 'private_message:receive')).toHaveLength(1);
    expect(got(b1, 'private_message:receive')[0].data.silent).toBe(true);

    // Sender echo reached BOTH of a's tabs.
    expect(got(a1, 'private_message:receive')).toHaveLength(1);
    expect(got(a2, 'private_message:receive')).toHaveLength(1);

    // Bell notification reaches all tabs; REST DM via NotificationService also marks sibling silent.
    notifEmitter.fn('b', 'notify:new', { id: 1, type: 'friend_request' });
    notifEmitter.fn('b', 'private_message:receive', { messageId: '99', fromUserId: 'a', text: 'via rest', conversationWith: 'a' });
    await Promise.all([sync(b1), sync(b2)]);
    expect(got(b1, 'notify:new')).toHaveLength(1);
    expect(got(b2, 'notify:new')).toHaveLength(1);
    expect(got(b2, 'private_message:receive')[1].data.silent).toBeUndefined();
    expect(got(b1, 'private_message:receive')[1].data.silent).toBe(true);

    // Closing a1 while a2 stays open must NOT notify b that a went offline!
    b2.log.length = 0;
    a1.disconnect();
    await until(() => state.getActiveSockets('a').length === 1);
    await sync(b2);
    expect(got(b2, 'user:disconnected')).toHaveLength(0);

    // Closing the LAST tab a2 notifies b that a went offline!
    a2.disconnect();
    await until(() => !state.hasActiveSocket('a'));
    await sync(b2);
    expect(got(b2, 'user:disconnected')).toHaveLength(1);
    expect(got(b2, 'user:disconnected')[0].data).toEqual({ userId: 'a' });
  });

  test('closeUserSockets (account lock) and closeSessionSockets (logout) close ALL tabs cleanly', async () => {
    const a1 = await openTab('a', { sid: 'sess-a', clientId: 'a1' });
    const a2 = await openTab('a', { sid: 'sess-a', clientId: 'a2' });
    const b1 = await openTab('b', { sid: 'sess-b', clientId: 'b1' });
    await Promise.all([sync(a1), sync(a2), sync(b1)]);

    state.closeUserSockets('a', 'session:kicked', { message: 'Locked', code: 'ACCOUNT_LOCKED' });
    await until(() => !a1.connected && !a2.connected);
    expect(got(a1, 'session:kicked')[0].data.code).toBe('ACCOUNT_LOCKED');
    expect(got(a2, 'session:kicked')[0].data.code).toBe('ACCOUNT_LOCKED');
    expect(b1.connected).toBe(true);

    // Logout closes ALL tabs of session 'sess-c' with session:logout without affecting b1.
    const c1 = await openTab('c', { sid: 'sess-c', clientId: 'c1' });
    const c2 = await openTab('c', { sid: 'sess-c', clientId: 'c2' });
    await Promise.all([sync(c1), sync(c2)]);
    state.closeSessionSockets('sess-c', 'session:logout', { code: 'SESSION_LOGGED_OUT' });
    await until(() => !c1.connected && !c2.connected);
    expect(got(c1, 'session:logout')[0].data.code).toBe('SESSION_LOGGED_OUT');
    expect(got(c2, 'session:logout')[0].data.code).toBe('SESSION_LOGGED_OUT');
    expect(b1.connected).toBe(true);
  });
});

describe('rate limits shared across same-session / same-user tabs', () => {
  test('per-user event limiter (#528) cannot be multiplied across tabs', async () => {
    const t1 = await openTab('a', { sid: 'sess-rate', clientId: 'r1' });
    const t2 = await openTab('a', { sid: 'sess-rate', clientId: 'r2' });
    await Promise.all([sync(t1), sync(t2)]);

    // Exhaust the 'create' bucket (capacity = 3) by alternating between Tab 1 and Tab 2.
    const cap = BUCKETS.create.capacity;
    for (let i = 0; i < cap + 2; i++) {
      const tab = i % 2 === 0 ? t1 : t2;
      tab.emit('room:create', { settings: {} });
    }
    await Promise.all([sync(t1), sync(t2)]);

    const rateErrors = [...got(t1, 'room:error'), ...got(t2, 'room:error')]
      .filter((e) => e.data && e.data.code === 'RATE_LIMITED');
    expect(rateErrors.length).toBeGreaterThanOrEqual(1);
  });

  test('flood protection shares 1s window across tabs of the same sessionId', async () => {
    const t1 = await openTab('a', { sid: 'sess-flood', clientId: 'f1' });
    const t2 = await openTab('a', { sid: 'sess-flood', clientId: 'f2' });
    await Promise.all([sync(t1), sync(t2)]);

    // Split > MAX_EVENTS_PER_SECOND (50) across 2 tabs (30 each = 60 total > 50).
    for (let i = 0; i < 30; i++) {
      t1.emit('net:ping', {});
      t2.emit('net:ping', {});
    }
    await until(() => [...got(t1, 'room:error'), ...got(t2, 'room:error')]
      .some((e) => e.data && e.data.code === 'RATE_LIMITED'));
    const floodErrs = [...got(t1, 'room:error'), ...got(t2, 'room:error')]
      .filter((e) => e.data && e.data.code === 'RATE_LIMITED');
    expect(floodErrs.length).toBeGreaterThanOrEqual(1);
  });
});
