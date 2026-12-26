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
 *   - Review fixes 2026-12-08: control survives a blip and the next series game, logout/lock reaches the online
 *     list, a cut flooder leaves its siblings alone, DM sound / challenge redirect go to a page that handles them
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ scheduleHomeUpdate: jest.fn(), register: jest.fn() }));
jest.mock('../managers/rank-cache', () => ({ standingOf: () => null, ratingsOf: () => ({}), onChange: () => {} }));
jest.mock('../managers/avatar-lookup', () => ({ avatarUrlFor: () => null }));
jest.mock('../db/database', () => ({ saveGame: jest.fn(), saveTournamentGame: jest.fn(), getProfileById: () => null }));

const mockRevoked = new Set(); // session ids getValidSession refuses (B577)
const mockSessionManager = {
  revokeOtherSessionsForUser: jest.fn(),
  getValidSession: jest.fn((sid) => (mockRevoked.has(sid) ? null : { sessionId: sid })),
};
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
jest.mock('../managers/AbandonmentService', () => ({ record: jest.fn(), budgetFor: (_id, base) => base }));
jest.mock('../managers/RatingService', () => ({ ...jest.requireActual('../managers/RatingService'), recordGame: jest.fn(() => true) }));
jest.mock('../socket/handlers/TournamentHandler', () => ({ init: jest.fn(), register: jest.fn() }));
jest.mock('../socket/handlers/EngineHandler', () => ({ register: jest.fn() }));

const http = require('http');
const net = require('net');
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
const tickets = require('../socket/socket-ticket');
const tournamentManager = require('../managers/tournament/TournamentManager');
const tournamentState = require('../socket/tournamentState');
const TournamentMatchHandler = require('../socket/handlers/TournamentMatchHandler');

let server; let io; let url; let clients;

beforeAll((done) => {
  server = http.createServer();
  io = new Server(server);
  io.use((s, next) => {
    const a = (s.handshake && s.handshake.auth) || {};
    s.ticketVerified = true;
    s.user = {
      userId: a.uid,
      displayName: a.displayName || String(a.uid).toUpperCase(),
      isGuest: !!a.isGuest,
    };
    if (a.sid) s.sessionId = a.sid;
    if (a.route) s.data.route = a.route;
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
  mockRevoked.clear();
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

  test('#728 every admitted tab gets its own resume ticket, bound to its route; a refused tab gets none', async () => {
    const ticketOf = (c) => got(c, 'session:ticket').map((e) => e.data)[0];
    const [cf, direct] = [await openTab('a', { sid: 'sess-rt', clientId: 'rt-1' }), await openTab('a', { sid: 'sess-rt', clientId: 'rt-2', route: 'direct' })];
    await sync(cf); await sync(direct);
    expect(ticketOf(cf)).toEqual({ ticket: expect.any(String), ttl: tickets.RESUME_MS });
    expect(JSON.stringify(got(cf, 'session:me'))).not.toContain(ticketOf(cf).ticket); // the client caches that payload in localStorage
    expect(tickets.consume(ticketOf(cf).ticket, 'sess-rt', 'cf')).toBe(true);
    expect(tickets.consume(ticketOf(direct).ticket, 'sess-rt', 'cf')).toBe(false);
    expect(tickets.consume(ticketOf(direct).ticket, 'sess-rt', 'direct')).toBe(true);

    for (let i = 3; i <= config.MAX_SOCKETS_PER_SESSION; i++) await sync(await openTab('a', { sid: 'sess-rt', clientId: `rt-${i}` }));
    const refused = await openTab('a', { sid: 'sess-rt', clientId: 'rt-6' });
    await until(() => !refused.connected);
    expect(got(refused, 'session:tab_limit')).toHaveLength(1);
    expect(got(refused, 'session:ticket')).toHaveLength(0);
  });

  test('#728 the countdown of a resume ticket starts when its socket closes', async () => {
    const expire = jest.spyOn(tickets, 'expireResume');
    try {
      const tab = await openTab('a', { sid: 'sess-rc', clientId: 'rc-1' });
      await sync(tab);
      expect(expire).not.toHaveBeenCalled();
      tab.disconnect();
      await until(() => expire.mock.calls.length > 0);
      expect(expire).toHaveBeenCalledWith(got(tab, 'session:ticket')[0].data.ticket);
    } finally { expire.mockRestore(); }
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

describe('#634: legacy object-form game:move (dropped, F631 item 5)', () => {
  test('a cached client\'s game:move is ignored: no ack, no reply, board unchanged, socket stays up; game:move2 still plays', async () => {
    const { room, engine } = makeLiveGameRoom('a', 'b');
    const a1 = await openTab('a', { sid: 'sess-a', clientId: 'a1', roomPage: true, roomId: room.roomId });
    await sync(a1);
    a1.log.length = 0;
    const ack = jest.fn();
    a1.emit('game:move', { x: 7, y: 7, moveId: 'old-1' }, ack);
    await sync(a1);
    expect(ack).not.toHaveBeenCalled();
    expect(a1.log.filter((e) => /^game:(moved2|error)$/.test(e.ev))).toEqual([]);
    expect(engine.moveCount).toBe(0);
    expect(a1.connected).toBe(true);
    const ok = await new Promise((r) => a1.emit('game:move2', [7, 7, 'new-1'], r));
    expect(ok).toMatchObject({ ok: true });
    expect(engine.moveCount).toBe(1);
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
    const moveAck2 = await new Promise((r) => a2.emit('game:move2', [7, 7, 'm1'], r));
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

    const moveAck1 = await new Promise((r) => a1.emit('game:move2', [7, 7, 'm2'], r));
    expect(moveAck1).toMatchObject({ error: expect.any(String), code: 'NOT_CONTROLLING_TAB' });
    const moveAck2Ok = await new Promise((r) => a2.emit('game:move2', [7, 7, 'm3'], r));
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
    expect(got(b2, 'notify:new')[0].data.silent).toBeUndefined();
    expect(got(b1, 'notify:new')[0].data.silent).toBe(true);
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

// ── Review findings on F573 (2026-12-08) ────────────────────────────────────

/** A live best-of-N tournament match a–b on pairing p1 (manager stubbed, everything below it real). */
function makeLiveMatch() {
  const entries = new Map(['a', 'b'].map((u) => [`e-${u}`, { entryId: `e-${u}`, userId: u, displayName: u.toUpperCase(), isGuest: false }]));
  const tournament = {
    tournamentId: 't1', name: 'T', entries,
    ruleSet: { boardSize: 15, winningRule: 'freestyle', timerMode: 'per_game', timerSeconds: 300, seriesMode: 'fixed_count', seriesGameCount: 3 },
  };
  const pairing = { pairingId: 'p1', player1EntryId: 'e-a', player2EntryId: 'e-b', state: 'InProgress', games: [], seriesScore: null };
  jest.spyOn(tournamentManager, 'getTournament').mockReturnValue(tournament);
  jest.spyOn(tournamentManager, 'getPairing').mockReturnValue(pairing);
  const record = jest.spyOn(tournamentManager, 'recordPairingResult').mockReturnValue({ seriesComplete: false });
  return { pairing, record, start: () => TournamentMatchHandler.startMatch(io, 't1', 'p1') };
}

const MATCH = { tournamentId: 't1', pairingId: 'p1' };
const lastControl = (c, ev) => { const l = got(c, ev); return l.length ? l[l.length - 1].data.controlling : undefined; };

afterEach(() => {
  jest.restoreAllMocks();
  for (const g of tournamentState.tournamentGraceTimers.values()) clearTimeout(g.timeout);
  tournamentState.tournamentGraceTimers.clear();
  tournamentState.tournamentGameMap.clear();
});

describe.each(['room', 'rated room', 'tmatch'])('control after the controlling tab drops and reconnects (%s)', (kind) => {
  const CONTROL = kind === 'tmatch' ? 'tmatch:control' : 'room:control';
  let place; let takeControl; let move;

  beforeEach(() => {
    if (kind !== 'tmatch') {
      const { room, engine } = makeLiveGameRoom('a', 'b');
      engine.ranked = kind === 'rated room'; // a rated game runs on during an absence, an unrated one pauses
      expect(engine.isRated()).toBe(kind === 'rated room');
      place = { roomPage: true, roomId: room.roomId };
      takeControl = (c) => c.emit('room:take_control', { roomId: room.roomId });
      move = (c) => new Promise((r) => { c.emit('game:move2', [7, 7, 'm1'], r); });
    } else {
      makeLiveMatch().start();
      place = { roomPage: false, tmatchPairingId: 'p1' };
      takeControl = (c) => c.emit('tmatch:take_control', MATCH);
      move = (c) => new Promise((r) => { c.emit('tmatch:move2', [7, 7, 'm1', 'p1'], r); });
    }
  });

  const open = async (clientId, extra = {}) => {
    const c = await openTab('a', { clientId, ...place, ...extra });
    await sync(c);
    return c;
  };
  const drop = async (c) => {
    const n = state.getActiveSockets('a').length;
    c.disconnect();
    await until(() => state.getActiveSockets('a').length === n - 1);
  };

  test('the tab gets control back; the sibling promoted meanwhile is told it is view-only', async () => {
    const a1 = await open('a1');
    const a2 = await open('a2');
    a2.emit('presence:set', { presence: 'away' });
    await sync(a2);
    await drop(a1);
    await sync(a2);
    expect(lastControl(a2, CONTROL)).toBe(true);

    const back = await open('a1', { reconnect: true });
    await sync(a2);
    expect(lastControl(back, CONTROL)).toBe(true);
    expect(lastControl(a2, CONTROL)).toBe(false);
    expect(await move(a2)).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });
    expect(await move(back)).toMatchObject({ ok: true });
  });

  test('every tab drops (real outage) and the sibling is back first: the controlling tab still gets control', async () => {
    const a1 = await open('a1');
    const a2 = await open('a2');
    await drop(a1);
    await drop(a2);
    const back2 = await open('a2', { reconnect: true });
    const back1 = await open('a1', { reconnect: true });
    await sync(back2);
    expect(lastControl(back2, CONTROL)).toBe(false);
    expect(await move(back2)).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });
    expect(await move(back1)).toMatchObject({ ok: true });
  });

  test('"Play here" in another tab before the drop or during it wins over the returning tab', async () => {
    const a1 = await open('a1');
    const a2 = await open('a2');
    const a3 = await open('a3');
    await drop(a1);
    await sync(a3); // newest visible tab was promoted
    expect(lastControl(a3, CONTROL)).toBe(true);
    takeControl(a2);
    await sync(a2);
    const back = await open('a1', { reconnect: true });
    await sync(a2);
    expect(lastControl(back, CONTROL)).toBe(false);
    expect(lastControl(a2, CONTROL)).toBe(true);
    expect(await move(back)).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });
    expect(await move(a2)).toMatchObject({ ok: true });
  });

  test('a promoted sibling that drops itself also gets control back when the first tab never returns', async () => {
    const a1 = await open('a1');
    const a2 = await open('a2');
    await drop(a1);
    const a3 = await open('a3');
    await drop(a2);
    await sync(a3);
    expect(lastControl(a3, CONTROL)).toBe(true);
    const back2 = await open('a2', { reconnect: true });
    await sync(a3);
    expect(lastControl(a3, CONTROL)).toBe(false);
    expect(await move(back2)).toMatchObject({ ok: true });
  });

  test('a new tab (other clientId) never claims the dropped tab\'s control', async () => {
    const a1 = await open('a1');
    const a2 = await open('a2');
    await drop(a1);
    const fresh = await open('a9');
    await sync(a2);
    expect(lastControl(fresh, CONTROL)).toBe(false);
    expect(await move(a2)).toMatchObject({ ok: true });
  });
});

describe('control across the games of a tournament series', () => {
  const page = { roomPage: false, tmatchPairingId: 'p1' };
  const resign = async (c) => { c.emit('tmatch:resign', MATCH); await sync(c); };

  test('"Play here" lasts into the next game; the board is dropped when the series ends', async () => {
    const m = makeLiveMatch();
    const a1 = await openTab('a', { clientId: 'a1', ...page });
    const a2 = await openTab('a', { clientId: 'a2', ...page });
    await Promise.all([sync(a1), sync(a2)]);
    m.start();
    a2.emit('tmatch:take_control', MATCH);
    await sync(a2);

    await resign(a2); // game 1 over, series goes on
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
    m.start();
    await Promise.all([sync(a1), sync(a2)]);
    expect(lastControl(a2, 'tmatch:control')).toBe(true);
    expect(lastControl(a1, 'tmatch:control')).toBe(false);
    expect(await new Promise((r) => { a1.emit('tmatch:move2', [7, 7, 'm1', 'p1'], r); })).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });

    m.record.mockReturnValue({ seriesComplete: true });
    await resign(a2);
    expect(gameControl.getController('tmatch:p1', 'a')).toBeNull();
  });

  test('controlling tab blips between two games: it controls the next one', async () => {
    const m = makeLiveMatch();
    const a1 = await openTab('a', { clientId: 'a1', ...page });
    const a2 = await openTab('a', { clientId: 'a2', ...page });
    await Promise.all([sync(a1), sync(a2)]);
    m.start();
    await resign(a1);
    a1.disconnect();
    await until(() => state.getActiveSockets('a').length === 1);
    const back = await openTab('a', { clientId: 'a1', reconnect: true, ...page });
    await Promise.all([sync(back), sync(a2)]);
    m.start();
    await Promise.all([sync(back), sync(a2)]);
    expect(lastControl(back, 'tmatch:control')).toBe(true);
    expect(lastControl(a2, 'tmatch:control')).toBe(false);
  });

  test('series closed between two games (walkover, cancel): state dropped; never while a game is live', async () => {
    const m = makeLiveMatch();
    const a1 = await openTab('a', { clientId: 'a1', ...page });
    const a2 = await openTab('a', { clientId: 'a2', ...page });
    await Promise.all([sync(a1), sync(a2)]);
    m.start();
    TournamentMatchHandler.releasePairing('p1'); // e.g. organizer result while the game still runs
    expect(await new Promise((r) => { a2.emit('tmatch:move2', [7, 7, 'm1', 'p1'], r); })).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });
    await resign(a1);
    expect(gameControl.getController('tmatch:p1', 'a')).not.toBeNull();
    TournamentMatchHandler.releasePairing('p1');
    expect(gameControl.getController('tmatch:p1', 'a')).toBeNull();

    m.start();
    TournamentMatchHandler.forceCancelMatch(io, 't1', 'p1');
    expect(gameControl.getController('tmatch:p1', 'a')).toBeNull();
  });

  test('the controlling tab closed between games: a tab still there controls the next one', async () => {
    const m = makeLiveMatch();
    const a1 = await openTab('a', { clientId: 'a1', ...page });
    const a2 = await openTab('a', { clientId: 'a2', ...page });
    await Promise.all([sync(a1), sync(a2)]);
    m.start();
    await resign(a1);
    a1.disconnect();
    await until(() => state.getActiveSockets('a').length === 1);
    m.start();
    await sync(a2);
    expect(lastControl(a2, 'tmatch:control')).toBe(true);
  });
});

describe('online list after account lock / logout', () => {
  test.each([
    ['closeUserSockets', () => state.closeUserSockets('a', 'session:kicked', { code: 'ACCOUNT_LOCKED' })],
    ['closeSessionSockets', () => state.closeSessionSockets('sess-a', 'session:logout', { code: 'SESSION_LOGGED_OUT' })],
  ])('%s: lobby watchers get online_patch with the user in `left`', async (_name, close) => {
    const watcher = await openTab('b', { roomPage: false });
    watcher.emit('lobby:subscribe');
    await sync(watcher);
    const a1 = await openTab('a', { clientId: 'a1', roomPage: false });
    const a2 = await openTab('a', { clientId: 'a2', roomPage: false });
    const patches = (key, pick) => got(watcher, 'lobby:online_patch').flatMap((e) => (e.data[key] || []).map(pick));
    await until(() => patches('joined', (u) => u.userId).includes('a'), 1000);

    close();
    await until(() => !a1.connected && !a2.connected);
    await until(() => patches('left', (id) => id).includes('a'), 1000);
  }, 20_000); // two 1.5 s broadcast debounces
});

describe('flood cut on a shared session bucket', () => {
  let offset; let realNow;
  const saved = { max: config.MAX_EVENTS_PER_SECOND, streak: config.FLOOD_DISCONNECT_STREAK };
  beforeEach(() => {
    config.MAX_EVENTS_PER_SECOND = 20;
    config.FLOOD_DISCONNECT_STREAK = 2;
    offset = 0;
    realNow = Date.now;
    jest.spyOn(Date, 'now').mockImplementation(() => realNow.call(Date) + offset);
  });
  afterEach(() => { config.MAX_EVENTS_PER_SECOND = saved.max; config.FLOOD_DISCONNECT_STREAK = saved.streak; });

  const settle = () => new Promise((r) => { setTimeout(r, 40); });
  /** One over-limit window sent by `c`, then move to the next window. */
  const floodWindow = async (c, n = 40) => {
    for (let i = 0; i < n; i++) c.emit('net:ping', {});
    await settle();
    offset += 1000;
  };

  test('the flooder is cut, not the sibling whose event closes the window; siblings and new tabs then work', async () => {
    const flooder = await openTab('a', { clientId: 'f1' });
    const sibling = await openTab('a', { clientId: 'f2' });
    await floodWindow(flooder);
    await floodWindow(flooder);
    await sync(sibling); // this event finds the second bad window
    await until(() => !flooder.connected);
    expect(sibling.connected).toBe(true);

    offset += 5000;
    await sync(sibling);
    const fresh = await openTab('a', { clientId: 'f3' });
    await sync(fresh);
    expect(sibling.connected).toBe(true);
    expect(fresh.connected).toBe(true);
  });

  test('the flooder left by itself: nobody is cut for it', async () => {
    const flooder = await openTab('a', { clientId: 'f1' });
    const sibling = await openTab('a', { clientId: 'f2' });
    await floodWindow(flooder);
    await floodWindow(flooder);
    flooder.disconnect();
    await until(() => state.getActiveSockets('a').length === 1);
    await sync(sibling);
    offset += 5000;
    await sync(sibling);
    expect(sibling.connected).toBe(true);
  });

  test('a flooder that comes back and goes on is cut again; a flood split over two tabs is still cut', async () => {
    const sibling = await openTab('a', { clientId: 'f2' });
    for (let round = 0; round < 2; round++) {
      const flooder = await openTab('a', { clientId: 'f1', reconnect: round > 0 });
      await floodWindow(flooder);
      await floodWindow(flooder);
      flooder.emit('net:ping', {});
      await until(() => !flooder.connected);
      expect(sibling.connected).toBe(true);
    }
    offset += 5000;
    const t1 = await openTab('a', { clientId: 's1' });
    const t2 = await openTab('a', { clientId: 's2' });
    for (let w = 0; w < 2; w++) {
      for (let i = 0; i < 15; i++) { t1.emit('net:ping', {}); t2.emit('net:ping', {}); } // each alone is under the limit
      await settle();
      offset += 1000;
    }
    t1.emit('net:ping', {});
    await until(() => !t1.connected || !t2.connected);
    expect(sibling.connected).toBe(true);
  });
});

describe('the one chosen tab must be a page that handles the event', () => {
  const PAGES = {
    lobby: { page: 'lobby', roomPage: false },
    room: { page: 'room', roomPage: true, roomId: 'ROOMX' },
    tournament: { page: 'tournament', roomPage: false },
    tmatch: { page: 'tmatch', roomPage: false, tmatchPairingId: 'p9' },
  };
  /** A background lobby tab plus a newer, visible tab on another page. */
  const openPair = async (uid, other) => {
    const lobby = await openTab(uid, { clientId: 'l', ...PAGES.lobby });
    lobby.emit('presence:set', { presence: 'away' });
    await sync(lobby);
    const top = await openTab(uid, { clientId: 'o', ...PAGES[other] });
    await sync(top);
    return { lobby, top };
  };

  test.each(['room', 'tournament', 'tmatch'])('DM sound goes to the background lobby, not the visible %s page (socket and REST)', async (other) => {
    const { lobby, top } = await openPair('b', other);
    const a = await openTab('a', PAGES.lobby);
    a.emit('private_message:send', { toUserId: 'b', text: 'hi' });
    await sync(a);
    notifEmitter.fn('b', 'private_message:receive', { messageId: '9', fromUserId: 'a', text: 'rest', conversationWith: 'a' });
    await Promise.all([sync(lobby), sync(top)]);
    expect(got(lobby, 'private_message:receive').map((e) => e.data.silent)).toEqual([undefined, undefined]);
    expect(got(top, 'private_message:receive').map((e) => e.data.silent)).toEqual([true, true]);
  });

  test('two lobby tabs: the visible one still gets the sound', async () => {
    const { lobby, top } = await openPair('b', 'lobby');
    notifEmitter.fn('b', 'private_message:receive', { messageId: '9', fromUserId: 'a', text: 'rest', conversationWith: 'a' });
    await Promise.all([sync(lobby), sync(top)]);
    expect(got(lobby, 'private_message:receive')[0].data.silent).toBe(true);
    expect(got(top, 'private_message:receive')[0].data.silent).toBeUndefined();
  });

  test.each(['tournament', 'tmatch'])('a seated challenge opens from the lobby tab, not the visible %s page', async (other) => {
    const { lobby, top } = await openPair('a', other);
    const room = roomManager.createRoom({ userId: 'a', displayName: 'A', isGuest: false }, {}).room;
    challengeHooks.onSeated(room, ['a']);
    await Promise.all([sync(lobby), sync(top)]);
    expect(got(lobby, 'room:joined')).toHaveLength(1);
    expect(got(top, 'room:joined')).toHaveLength(0);
  });

  test('a seated challenge landing on an existing room.html tab attaches it, keeps presence active, and grants control', async () => {
    const { lobby, top: roomTab } = await openPair('a', 'room');
    // Simulate a room.html tab that had previously left/detached from an earlier room (unsettled = false).
    const oldRoom = roomManager.createRoom({ userId: 'a', displayName: 'A', isGuest: false }, {}).room;
    roomTab.emit('room:leave');
    await sync(roomTab);
    expect(roomManager.getRoom(oldRoom.roomId)).toBeNull();

    const { room } = makeLiveGameRoom('a', 'b');
    challengeHooks.onSeated(room, ['a']);
    await Promise.all([sync(lobby), sync(roomTab)]);

    expect(got(roomTab, 'room:joined')).toHaveLength(1);
    expect(got(lobby, 'room:joined')).toHaveLength(0);
    expect(lastControl(roomTab, 'room:control')).toBe(true);

    // room-socket.js reports active presence immediately after room:joined; must stay active, not flip to away.
    roomTab.emit('room:presence', { presence: 'active' });
    await sync(roomTab);
    expect(room.users.get('a').presence).toBe('active');

    // Moving from this tab is allowed (attached + controlling).
    const ack = await new Promise((r) => roomTab.emit('game:move2', [7, 7, 'm-seated'], r));
    expect(ack.ok).toBe(true);
  });

  test('a client from before auth.page: room and match pages are still recognised', async () => {
    const lobby = await openTab('b', { clientId: 'l', roomPage: false });
    lobby.emit('presence:set', { presence: 'away' });
    await sync(lobby);
    const roomTab = await openTab('b', { clientId: 'o', roomPage: true });
    await sync(roomTab);
    notifEmitter.fn('b', 'private_message:receive', { messageId: '9', fromUserId: 'a', text: 'rest', conversationWith: 'a' });
    await Promise.all([sync(lobby), sync(roomTab)]);
    expect(got(lobby, 'private_message:receive')[0].data.silent).toBeUndefined();
  });
});

describe('fair-play presence on room tab close / detach (B575)', () => {
  test.each(['close', 'detach'])(
    'rated game: %s of visible tab with an away tab left records one away stretch and ends it when shown again',
    async (action) => {
      const { room, engine } = makeLiveGameRoom('a', 'b');
      engine.ranked = true;
      expect(engine.isRated()).toBe(true);

      const aAway = await openTab('a', { clientId: 'a-away', roomPage: true, roomId: room.roomId });
      const aVis  = await openTab('a', { clientId: 'a-vis',  roomPage: true, roomId: room.roomId });
      const bTab  = await openTab('b', { clientId: 'b-1',    roomPage: true, roomId: room.roomId });
      await Promise.all([sync(aAway), sync(aVis), sync(bTab)]);

      // Mark aAway hidden while aVis stays visible → still active at table, no away stretch.
      aAway.emit('room:presence', { presence: 'away' });
      await sync(aAway);
      expect(room.users.get('a').presence).toBe('active');
      expect(engine.fairPlay && engine.fairPlay.players.a).toBeFalsy();

      // Close or detach the visible tab → only the away tab remains on the room.
      if (action === 'close') {
        aVis.disconnect();
        await until(() => state.getActiveSockets('a').length === 1);
      } else {
        aVis.emit('room:detach');
        await sync(aVis);
      }
      await sync(bTab);

      expect(room.users.get('a').presence).toBe('away');
      const fp = engine.fairPlay && engine.fairPlay.players.a;
      expect(fp).toBeDefined();
      expect(fp.awayCount).toBe(1);
      expect(typeof fp.awaySince).toBe('number');
      expect(fp.disconnects).toBe(0);

      // Showing the remaining tab closes the stretch without adding another.
      aAway.emit('room:presence', { presence: 'active' });
      await sync(aAway);
      expect(room.users.get('a').presence).toBe('active');
      expect(fp.awayCount).toBe(1);
      expect(fp.awaySince).toBeNull();
      expect(fp.awayMs).toBeGreaterThanOrEqual(0);
    },
  );

  test.each(['close', 'detach'])(
    'rated game: %s of the LAST room tab (even with a lobby tab open) reports absence only, not away + disconnect',
    async (action) => {
      const { room, engine } = makeLiveGameRoom('a', 'b');
      engine.ranked = true;

      const aRoom  = await openTab('a', { clientId: 'a-room',  roomPage: true,  roomId: room.roomId });
      const aLobby = await openTab('a', { clientId: 'a-lobby', roomPage: false, page: 'lobby' });
      const bTab   = await openTab('b', { clientId: 'b-1',     roomPage: true,  roomId: room.roomId });
      await Promise.all([sync(aRoom), sync(aLobby), sync(bTab)]);

      if (action === 'close') {
        aRoom.disconnect();
        await until(() => state.getActiveSockets('a').length === 1);
      } else {
        aRoom.emit('room:detach');
        await sync(aRoom);
      }
      await sync(bTab);

      expect(room.users.get('a').presence).toBe('disconnected');
      const fp = engine.fairPlay && engine.fairPlay.players.a;
      expect(fp).toBeDefined();
      expect(fp.disconnects).toBe(1);
      expect(typeof fp.discSince).toBe('number');
      expect(fp.awayCount).toBe(0);
      expect(fp.awaySince).toBeNull();
    },
  );

  test('rated game: closing one of two away tabs does not double-count; closing one of two active tabs records nothing', async () => {
    const { room, engine } = makeLiveGameRoom('a', 'b');
    engine.ranked = true;

    const a1 = await openTab('a', { clientId: 'a-1', roomPage: true, roomId: room.roomId });
    const a2 = await openTab('a', { clientId: 'a-2', roomPage: true, roomId: room.roomId });
    const a3 = await openTab('a', { clientId: 'a-3', roomPage: true, roomId: room.roomId });
    await Promise.all([sync(a1), sync(a2), sync(a3)]);

    // Closing one active tab while two remain active → no away stretch.
    a3.disconnect();
    await until(() => state.getActiveSockets('a').length === 2);
    expect(room.users.get('a').presence).toBe('active');
    expect(engine.fairPlay && engine.fairPlay.players.a).toBeFalsy();

    // Both remaining tabs go away → 1 away stretch.
    a1.emit('room:presence', { presence: 'away' });
    a2.emit('room:presence', { presence: 'away' });
    await Promise.all([sync(a1), sync(a2)]);
    expect(room.users.get('a').presence).toBe('away');
    expect(engine.fairPlay.players.a.awayCount).toBe(1);

    // Closing one of the two away tabs → still the same single open stretch.
    a2.disconnect();
    await until(() => state.getActiveSockets('a').length === 1);
    expect(room.users.get('a').presence).toBe('away');
    expect(engine.fairPlay.players.a.awayCount).toBe(1);
    expect(typeof engine.fairPlay.players.a.awaySince).toBe('number');
  });
});

describe('B576: half-open sockets at MAX_SOCKETS_PER_SESSION (5)', () => {
  let proxy;
  let proxyUrl;
  let proxyPairs;
  let proxyBlackholed;
  let origProbeMs;

  beforeEach(async () => {
    origProbeMs = config.TAB_LIMIT_PROBE_MS;
    config.TAB_LIMIT_PROBE_MS = 250;
    proxyPairs = [];
    proxyBlackholed = false;
    const srvPort = server.address().port;
    proxy = net.createServer((cSock) => {
      if (proxyBlackholed) {
        // Dead network: any follow-up polling TCP connection also drops silently.
        proxyPairs.push({ cSock, sSock: null });
        cSock.on('error', () => {});
        return;
      }
      const sSock = net.connect(srvPort, '127.0.0.1');
      const pair = { cSock, sSock };
      proxyPairs.push(pair);
      cSock.on('data', (d) => { if (!proxyBlackholed) sSock.write(d); });
      sSock.on('data', (d) => { if (!proxyBlackholed) cSock.write(d); });
      cSock.on('end', () => { if (!proxyBlackholed) sSock.end(); });
      sSock.on('end', () => { if (!proxyBlackholed) cSock.end(); });
      cSock.on('error', () => { if (!proxyBlackholed) sSock.destroy(); });
      sSock.on('error', () => { if (!proxyBlackholed) cSock.destroy(); });
    });
    await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
    proxyUrl = `http://127.0.0.1:${proxy.address().port}`;
  });

  afterEach(async () => {
    config.TAB_LIMIT_PROBE_MS = origProbeMs;
    for (const p of proxyPairs) {
      if (p.cSock) p.cSock.destroy();
      if (p.sSock) p.sSock.destroy();
    }
    await new Promise((r) => proxy.close(r));
  });

  async function openVia(targetUrl, uid, { sid = `sess-${uid}`, clientId = null, transports = ['websocket'], ...rest } = {}) {
    const auth = { uid, sid, ...rest };
    if (clientId) auth.clientId = clientId;
    const c = connectClient(targetUrl, { auth, transports, reconnection: false, forceNew: true });
    c.log = [];
    c.onAny((ev, data) => c.log.push({ ev, data }));
    clients.push(c);
    await new Promise((resolve, reject) => {
      c.once('connect', resolve);
      c.once('connect_error', reject);
    });
    return c;
  }

  /** Freeze all proxied connections (and any follow-up polling attempts): server TCP socket stays open, peer vanishes silently. */
  function blackholeProxySockets() {
    proxyBlackholed = true;
    for (const p of proxyPairs) {
      if (p.cSock) p.cSock.destroy();
    }
  }

  test('5 sockets with 1 half-open → new tab (fresh clientId) gets in without reload; 4 live siblings untouched', async () => {
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openVia(url, 'a', { sid: 'sess-ho1', clientId: `live-${i}` });
      await sync(t);
      live.push(t);
    }
    const ghost = await openVia(proxyUrl, 'a', { sid: 'sess-ho1', clientId: 'ghost-5' });
    await sync(ghost);
    expect(state.getActiveSockets('a')).toHaveLength(5);

    blackholeProxySockets();
    // Server still thinks all 5 are open (engine.io ping timeout is ~45 s).
    expect(state.getActiveSockets('a')).toHaveLength(5);

    // New/reloaded tab with a brand-new clientId connects → server probes siblings, reaps ghost, admits tab 6.
    const tab6 = await openVia(url, 'a', { sid: 'sess-ho1', clientId: 'reload-6' });
    await sync(tab6);
    expect(tab6.connected).toBe(true);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(0);
    expect(got(tab6, 'session:me')).toHaveLength(1);
    expect(state.getActiveSockets('a')).toHaveLength(5);
    // Every live sibling stayed connected and responsive.
    for (const t of live) {
      expect(t.connected).toBe(true);
      await sync(t);
    }
  });

  test('all 5 sockets half-open → reloaded tab reaps all 5 ghosts and gets in; subsequent tabs connect at once', async () => {
    for (let i = 1; i <= 5; i++) {
      const g = await openVia(proxyUrl, 'a', { sid: 'sess-ho-all', clientId: `g-${i}` });
      await sync(g);
    }
    expect(state.getActiveSockets('a')).toHaveLength(5);

    blackholeProxySockets();
    expect(state.getActiveSockets('a')).toHaveLength(5);

    const fresh1 = await openVia(url, 'a', { sid: 'sess-ho-all', clientId: 'fresh-1' });
    await sync(fresh1);
    expect(fresh1.connected).toBe(true);
    expect(got(fresh1, 'session:tab_limit')).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(1);

    const fresh2 = await openVia(url, 'a', { sid: 'sess-ho-all', clientId: 'fresh-2' });
    await sync(fresh2);
    expect(fresh2.connected).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(2);
  });

  test('5 LIVE sockets → 6th tab is still refused fast (early exit on pong) and zero live siblings are kicked', async () => {
    // Use a long probe timeout so waiting it out would clearly exceed the fast-refusal bound.
    config.TAB_LIMIT_PROBE_MS = 2000;
    const live = [];
    for (let i = 1; i <= 5; i++) {
      const t = await openVia(url, 'a', { sid: 'sess-live5', clientId: `l-${i}` });
      await sync(t);
      live.push(t);
    }

    const t0 = Date.now();
    const tab6 = await openVia(url, 'a', { sid: 'sess-live5', clientId: 'l-6' });
    await until(() => !tab6.connected);
    const elapsed = Date.now() - t0;

    expect(got(tab6, 'session:tab_limit')).toHaveLength(1);
    expect(got(tab6, 'session:tab_limit')[0].data).toMatchObject({ code: 'TOO_MANY_TABS', limit: 5 });
    expect(elapsed).toBeLessThan(1200);
    expect(state.getActiveSockets('a')).toHaveLength(5);
    for (const t of live) {
      expect(t.connected).toBe(true);
      await sync(t);
    }
  });

  test('concurrent 6th and 7th tabs with 4 live + 1 half-open → cap stays 5 (exactly one admitted, one refused)', async () => {
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openVia(url, 'a', { sid: 'sess-race', clientId: `r-${i}` });
      await sync(t);
      live.push(t);
    }
    const ghost = await openVia(proxyUrl, 'a', { sid: 'sess-race', clientId: 'r-ghost' });
    await sync(ghost);
    blackholeProxySockets();

    const [t6, t7] = await Promise.all([
      openVia(url, 'a', { sid: 'sess-race', clientId: 'r-6' }),
      openVia(url, 'a', { sid: 'sess-race', clientId: 'r-7' }),
    ]);
    await until(() => [t6, t7].filter((t) => !t.connected).length === 1);
    const winner = t6.connected ? t6 : t7;
    const loser = t6.connected ? t7 : t6;
    await sync(winner);

    expect(got(winner, 'session:tab_limit')).toHaveLength(0);
    expect(got(loser, 'session:tab_limit')).toHaveLength(1);
    expect(live.every((t) => t.connected)).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('half-open room tab at 5/5 reloaded on same room → admitted without spurious game:interrupted flash', async () => {
    const { room } = makeLiveGameRoom('a', 'b');
    const bTab = await openVia(url, 'b', { sid: 'sess-b', clientId: 'b-1', roomPage: true, roomId: room.roomId });
    const aRoomGhost = await openVia(proxyUrl, 'a', { sid: 'sess-room-ho', clientId: 'a-room-old', roomPage: true, roomId: room.roomId });
    const aLobbies = [];
    for (let i = 1; i <= 4; i++) {
      const l = await openVia(url, 'a', { sid: 'sess-room-ho', clientId: `a-lob-${i}`, roomPage: false, page: 'lobby' });
      aLobbies.push(l);
    }
    await Promise.all([sync(bTab), sync(aRoomGhost), ...aLobbies.map(sync)]);
    blackholeProxySockets();

    // Reload the room tab with a fresh clientId while 4 live lobbies + 1 half-open room tab sit in the index.
    const aRoomReload = await openVia(url, 'a', { sid: 'sess-room-ho', clientId: 'a-room-new', roomPage: true, roomId: room.roomId });
    await sync(aRoomReload);
    await sync(bTab);

    expect(aRoomReload.connected).toBe(true);
    expect(got(aRoomReload, 'session:tab_limit')).toHaveLength(0);
    expect(got(aRoomReload, 'room:joined').length).toBeGreaterThanOrEqual(1);
    expect(state.disconnectTimers.has('a')).toBe(false);
    expect(got(bTab, 'game:interrupted')).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('incoming tab aborts mid-probe → half-open sibling is still reaped in the background', async () => {
    for (let i = 1; i <= 4; i++) {
      const t = await openVia(url, 'a', { sid: 'sess-abort', clientId: `ab-${i}` });
      await sync(t);
    }
    const ghost = await openVia(proxyUrl, 'a', { sid: 'sess-abort', clientId: 'ab-ghost' });
    await sync(ghost);
    blackholeProxySockets();

    // Start connecting tab 6, then drop it before the 250 ms probe finishes.
    const aborting = connectClient(url, {
      auth: { uid: 'a', sid: 'sess-abort', clientId: 'ab-6' },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    clients.push(aborting);
    setTimeout(() => aborting.disconnect(), 40);

    await until(() => state.getActiveSockets('a').length === 4, 300);
    expect(state.getActiveSockets('a')).toHaveLength(4);
  });

  test('long-polling transport: half-open polling socket is reaped; 5 live polling tabs still refuse 6th', async () => {
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openVia(url, 'a', { sid: 'sess-poll', clientId: `p-${i}`, transports: ['polling'] });
      await sync(t);
      live.push(t);
    }
    const ghost = await openVia(proxyUrl, 'a', { sid: 'sess-poll', clientId: 'p-ghost', transports: ['polling'] });
    await sync(ghost);
    blackholeProxySockets();

    const p5 = await openVia(url, 'a', { sid: 'sess-poll', clientId: 'p-5', transports: ['polling'] });
    await sync(p5);
    expect(p5.connected).toBe(true);
    expect(got(p5, 'session:tab_limit')).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(5);

    // Now all 5 polling tabs are genuinely live → 6th is refused.
    const p6 = await openVia(url, 'a', { sid: 'sess-poll', clientId: 'p-6', transports: ['polling'] });
    await until(() => !p6.connected);
    expect(got(p6, 'session:tab_limit')).toHaveLength(1);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  describe('B577: the session or the tab goes away while the probe waits', () => {
    const SID = 'sess-old';
    const connecting = () => io.of('/')._preConnectSockets.size;

    /** 4 live + 1 half-open sibling, and a 6th tab the server is holding in the probe. */
    async function holdSixthTab(extraAuth = {}, opts = {}) {
      const live = [];
      for (let i = 1; i <= 4; i++) live.push(await openVia(url, 'a', { sid: SID, clientId: `s-${i}` }));
      const ghost = await openVia(proxyUrl, 'a', { sid: SID, clientId: 's-ghost' });
      await Promise.all([...live, ghost].map(sync));
      blackholeProxySockets();
      const tab6 = connectClient(url, {
        auth: { uid: 'a', sid: SID, clientId: 's-6', ...extraAuth },
        transports: ['websocket'], reconnection: false, forceNew: true, ...opts,
      });
      clients.push(tab6);
      const outcome = new Promise((resolve) => {
        tab6.once('connect', () => resolve('connected'));
        tab6.once('connect_error', (err) => resolve(err.message));
      });
      await until(() => connecting() === 1);
      return { live, tab6, outcome };
    }

    function httpReq(reqPath, { method = 'GET', body = null } = {}) {
      const { port } = server.address();
      return new Promise((resolve, reject) => {
        const req = http.request(
          { host: '127.0.0.1', port, path: reqPath, method, headers: { connection: 'close' } },
          (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => resolve(data));
          },
        );
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
      });
    }

    /** Send Socket.IO CONNECT + DISCONNECT in one polling batch so conn closes before io.use runs. */
    async function sendPreClosedPollingConnect(auth) {
      const openText = await httpReq('/socket.io/?EIO=4&transport=polling');
      const eioSid = JSON.parse(openText.slice(1)).sid;
      const pollPath = `/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(eioSid)}`;
      await httpReq(pollPath, { method: 'POST', body: `40${JSON.stringify(auth)}\x1e41` });
      // Drain the buffered Engine.IO close packet so polling's 30 s closeTimeout is cleared.
      await httpReq(pollPath).catch(() => {});
    }

    function captureFloodsFor(sid, fn) {
      let floods = null;
      const realSet = Map.prototype.set;
      const spy = jest.spyOn(Map.prototype, 'set').mockImplementation(function set(k, v) {
        if (k === sid && v && typeof v.refs === 'number') floods = this;
        return realSet.call(this, k, v);
      });
      return Promise.resolve().then(fn).finally(() => spy.mockRestore()).then((res) => ({ res, floods }));
    }

    test('another device logs in: it stays, the old tab gets AUTH_INVALID and revokes nothing', async () => {
      config.TAB_LIMIT_PROBE_MS = 2000;
      const { outcome } = await holdSixthTab();
      mockSessionManager.revokeOtherSessionsForUser.mockImplementationOnce(() => { mockRevoked.add(SID); });
      const newDevice = await openVia(url, 'a', { sid: 'sess-new', clientId: 'n-1' });

      expect(await outcome).toBe('AUTH_INVALID');
      await sync(newDevice);
      expect(newDevice.connected).toBe(true);
      expect(got(newDevice, 'session:kicked')).toHaveLength(0);
      expect(mockSessionManager.revokeOtherSessionsForUser.mock.calls).toEqual([['a', 'sess-new']]);
      expect(state.getActiveSockets('a').map((s) => s.sessionId)).toEqual(['sess-new']);
    });

    // Same order as routes/auth.js and AdminUserService: revoke the rows, then close the tracked sockets.
    test.each([
      ['logout', () => state.closeSessionSockets(SID, 'session:logout', { code: 'SESSION_LOGGED_OUT' })],
      ['account lock', () => state.closeUserSockets('a', 'session:kicked', { code: 'ACCOUNT_LOCKED' })],
    ])('%s: the waiting tab is refused', async (_name, closeSockets) => {
      config.TAB_LIMIT_PROBE_MS = 2000;
      const { outcome } = await holdSixthTab();
      mockRevoked.add(SID);
      closeSockets();
      expect(await outcome).toBe('AUTH_INVALID');
      expect(state.getActiveSockets('a')).toHaveLength(0);
    });

    test('session no longer valid, sockets not closed: refused, and the half-open sibling is still reaped', async () => {
      const { live, outcome } = await holdSixthTab();
      mockRevoked.add(SID);
      expect(await outcome).toBe('AUTH_INVALID');
      expect(state.getActiveSockets('a')).toHaveLength(4);
      await Promise.all(live.map(sync));
    });

    test('direct-route socket revoked mid-probe gets AUTH_TICKET (falls back to CF, does not blacklist direct)', async () => {
      const { live, outcome } = await holdSixthTab({ route: 'direct' });
      mockRevoked.add(SID);
      expect(await outcome).toBe('AUTH_TICKET');
      expect(connecting()).toBe(0);
      expect(state.getActiveSockets('a')).toHaveLength(4);
      await Promise.all(live.map(sync));
    });

    // A DB error says nothing about the session: AUTH_INVALID would send a signed-in user to login.html.
    test('session recheck throws: the conn is dropped, not refused, and the tab gets in on its own reconnect', async () => {
      const { live, outcome } = await holdSixthTab({}, { reconnection: true, reconnectionDelay: 10 });
      mockSessionManager.getValidSession.mockImplementationOnce(() => { throw new Error('SQLITE_BUSY'); });
      expect(await outcome).toBe('connected');
      expect(mockSessionManager.getValidSession).toHaveBeenCalledTimes(2);
      expect(connecting()).toBe(0);
      expect(state.getActiveSockets('a')).toHaveLength(5);
      await Promise.all(live.map(sync));
    });

    test('the waiting tab closes: no flood bucket and no connecting socket left behind', async () => {
      const { res: held, floods } = await captureFloodsFor(SID, () => holdSixthTab());
      expect(floods.get(SID).refs).toBe(5);

      held.tab6.disconnect();
      await until(() => state.getActiveSockets('a').length === 4); // ghost reaped
      await until(() => connecting() === 0);
      expect(floods.get(SID).refs).toBe(4);

      for (const t of held.live) t.disconnect();
      await until(() => state.getActiveSockets('a').length === 0);
      expect(floods.has(SID)).toBe(false);
    });

    test('pre-middleware close (40+41 polling batch) neither leaks flood refs unprobed nor probes siblings at cap', async () => {
      const preSid = 'sess-preclose';
      const { res: t1, floods } = await captureFloodsFor(preSid, async () => {
        const t = await openVia(url, 'a', { sid: preSid, clientId: 'pc-1' });
        await sync(t);
        return t;
      });
      expect(floods.get(preSid).refs).toBe(1);

      // Unprobed path (< 5 tabs): pre-closed handshake must not increment bucket.refs.
      await sendPreClosedPollingConnect({ uid: 'a', sid: preSid, clientId: 'pc-abort' });
      await new Promise((r) => setTimeout(r, 60));
      expect(connecting()).toBe(0);
      expect(floods.get(preSid).refs).toBe(1);

      // Probed path (4 live + 1 half-open): pre-closed 6th tab must not probe/reap the half-open sibling.
      config.TAB_LIMIT_PROBE_MS = 100;
      const live = [t1];
      for (let i = 2; i <= 4; i++) live.push(await openVia(url, 'a', { sid: preSid, clientId: `pc-${i}` }));
      const ghost = await openVia(proxyUrl, 'a', { sid: preSid, clientId: 'pc-ghost' });
      await Promise.all([...live, ghost].map(sync));
      blackholeProxySockets();
      expect(floods.get(preSid).refs).toBe(5);

      await sendPreClosedPollingConnect({ uid: 'a', sid: preSid, clientId: 'pc-6' });
      await new Promise((r) => setTimeout(r, 180));
      expect(connecting()).toBe(0);
      expect(state.getActiveSockets('a')).toHaveLength(5);
      expect(floods.get(preSid).refs).toBe(5);

      for (const t of live) t.disconnect();
      // Drop the half-open proxy server socket too so afterEach sees zero active sockets.
      for (const p of proxyPairs) if (p.sSock) p.sSock.destroy();
      await until(() => state.getActiveSockets('a').length === 0);
      expect(floods.has(preSid)).toBe(false);
    });
  });
});

describe('B578: slow-but-live sibling beyond TAB_LIMIT_PROBE_MS', () => {
  let delayProxy;
  let delayProxyUrl;
  let delayPairs;
  let delayTimers;
  let serverToClientDelayMs;
  let origProbeMs;
  let origReclaimMs;
  let origShieldMs;

  beforeEach(async () => {
    origProbeMs = config.TAB_LIMIT_PROBE_MS;
    origReclaimMs = config.TAB_LIMIT_RECLAIM_MS;
    origShieldMs = config.TAB_LIMIT_RECLAIM_SHIELD_MS;
    config.TAB_LIMIT_PROBE_MS = 250;
    config.TAB_LIMIT_RECLAIM_MS = 10_000;
    config.TAB_LIMIT_RECLAIM_SHIELD_MS = 10_000;

    delayPairs = [];
    delayTimers = new Set();
    serverToClientDelayMs = 0;

    const srvPort = server.address().port;
    delayProxy = net.createServer((cSock) => {
      const sSock = net.connect(srvPort, '127.0.0.1');
      delayPairs.push({ cSock, sSock });
      let lastDeliverAt = 0;
      const toClient = (fn) => {
        if (serverToClientDelayMs <= 0) {
          if (!cSock.destroyed) fn();
          return;
        }
        const now = Date.now();
        const at = Math.max(lastDeliverAt, now + serverToClientDelayMs);
        lastDeliverAt = at;
        const t = setTimeout(() => {
          delayTimers.delete(t);
          if (!cSock.destroyed) fn();
        }, at - now);
        delayTimers.add(t);
      };
      cSock.on('data', (d) => { if (!sSock.destroyed) sSock.write(d); });
      cSock.on('end', () => { if (!sSock.destroyed) sSock.end(); });
      cSock.on('error', () => { if (!sSock.destroyed) sSock.destroy(); });
      cSock.on('close', () => { if (!sSock.destroyed) sSock.destroy(); });
      sSock.on('data', (d) => toClient(() => cSock.write(d)));
      sSock.on('end', () => toClient(() => cSock.end()));
      sSock.on('error', () => { if (!cSock.destroyed) cSock.destroy(); });
    });
    await new Promise((r) => delayProxy.listen(0, '127.0.0.1', r));
    delayProxyUrl = `http://127.0.0.1:${delayProxy.address().port}`;
  });

  afterEach(async () => {
    config.TAB_LIMIT_PROBE_MS = origProbeMs;
    config.TAB_LIMIT_RECLAIM_MS = origReclaimMs;
    config.TAB_LIMIT_RECLAIM_SHIELD_MS = origShieldMs;
    // Disconnect clients with 0 proxy delay BEFORE tearing down delayProxy, so slow polling
    // tabs (still connected through the proxy at test end) deliver their 41 DISCONNECT cleanly.
    serverToClientDelayMs = 0;
    for (const c of clients) c.disconnect();
    await until(() => state._userSockets.size === 0);
    for (const t of delayTimers) clearTimeout(t);
    delayTimers.clear();
    for (const p of delayPairs) {
      if (p.cSock) p.cSock.destroy();
      if (p.sSock) p.sSock.destroy();
    }
    await new Promise((r) => delayProxy.close(r));
  });

  /** Client mirroring SocketClient: auto-reconnects on transport close and sets auth.reconnect=true on retry. */
  async function openClient(targetUrl, uid, {
    sid, clientId, transports = ['websocket'], reconnection = true, ...rest
  } = {}) {
    const auth = { uid, sid, ...rest };
    if (clientId) auth.clientId = clientId;
    const c = connectClient(targetUrl, {
      auth,
      transports,
      reconnection,
      reconnectionDelay: 20,
      reconnectionDelayMax: 40,
      forceNew: true,
    });
    c.log = [];
    c.disconnectReasons = [];
    c.connectCount = 0;
    c.onAny((ev, data) => c.log.push({ ev, data }));
    c.on('disconnect', (reason) => c.disconnectReasons.push(reason));
    c.on('connect', () => { c.connectCount++; });
    c.io.on('reconnect_attempt', () => {
      c.auth = Object.assign({}, c.auth, { reconnect: true });
    });
    clients.push(c);
    await new Promise((resolve, reject) => {
      c.once('connect', resolve);
      c.once('connect_error', reject);
    });
    return c;
  }

  test('4 live + 1 slow-but-live sibling (400 ms delay > 250 ms probe), 6th tab opens → slow tab reclaims without reload and 6th gets tab_limit', async () => {
    const sid = 'sess-slow-1';
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `sl-${i}`, reconnection: false });
      await sync(t);
      live.push(t);
    }
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'slow-5' });
    await sync(slow);
    serverToClientDelayMs = 400;

    const tab6 = await openClient(url, 'a', { sid, clientId: 'new-6', reconnection: false });
    // Slow tab receives transport close (not io server disconnect), auto-reconnects, and reclaims its slot.
    await until(() => slow.connectCount >= 2 && slow.connected && !tab6.connected, 500);
    await sync(slow);

    expect(slow.connected).toBe(true);
    expect(slow.disconnectReasons).toEqual(['transport close']);
    expect(got(slow, 'session:tab_limit')).toHaveLength(0);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(1);
    expect(got(tab6, 'session:tab_limit')[0].data).toMatchObject({ code: 'TOO_MANY_TABS', limit: 5 });
    for (const t of live) {
      expect(t.connected).toBe(true);
      expect(t.disconnectReasons).toHaveLength(0);
      await sync(t);
    }
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('slow board tab in a live game reclaims its slot, cancels disconnect grace, and regains game control', async () => {
    const sid = 'sess-slow-board';
    const { room } = makeLiveGameRoom('a', 'b');
    const bTab = await openClient(url, 'b', { sid: 'sess-b-slow', clientId: 'b-1', roomPage: true, roomId: room.roomId, reconnection: false });
    const aBoard = await openClient(delayProxyUrl, 'a', { sid, clientId: 'board-slow', roomPage: true, roomId: room.roomId });
    const lobbies = [];
    for (let i = 1; i <= 4; i++) {
      lobbies.push(await openClient(url, 'a', { sid, clientId: `lob-${i}`, roomPage: false, page: 'lobby', reconnection: false }));
    }
    await Promise.all([sync(bTab), sync(aBoard), ...lobbies.map(sync)]);
    serverToClientDelayMs = 400;

    const tab6 = await openClient(url, 'a', { sid, clientId: 'lob-6', roomPage: false, page: 'lobby', reconnection: false });
    await until(() => aBoard.connectCount >= 2 && aBoard.connected && !tab6.connected, 500);
    await sync(aBoard);
    await sync(bTab);

    expect(aBoard.connected).toBe(true);
    expect(got(aBoard, 'session:tab_limit')).toHaveLength(0);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(1);
    expect(state.disconnectTimers.has('a')).toBe(false);
    const ctrl = gameControl.getController(gameControl.roomKey(room.roomId), 'a');
    expect(ctrl && ctrl.clientId).toBe('board-slow');
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('persistently slow tab that reclaimed is shielded from displaced tab retries (no ping-pong loop)', async () => {
    const sid = 'sess-slow-shield';
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `sh-${i}`, reconnection: false });
      await sync(t);
      live.push(t);
    }
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'sh-slow' });
    await sync(slow);
    serverToClientDelayMs = 400;

    const tab6 = await openClient(url, 'a', { sid, clientId: 'sh-6', reconnection: false });
    await until(() => slow.connectCount >= 2 && slow.connected && !tab6.connected, 500);
    await sync(slow);

    // Link is STILL slow (400 ms > 250 ms probe). Displaced tab retries and a 7th tab tries to open:
    // both must be refused fast without kicking slow a second time.
    const t0 = Date.now();
    const tab6Retry = await openClient(url, 'a', { sid, clientId: 'sh-6', reconnection: false });
    await until(() => !tab6Retry.connected);
    const tab7 = await openClient(url, 'a', { sid, clientId: 'sh-7', reconnection: false });
    await until(() => !tab7.connected);
    const elapsed = Date.now() - t0;

    expect(got(tab6Retry, 'session:tab_limit')).toHaveLength(1);
    expect(got(tab7, 'session:tab_limit')).toHaveLength(1);
    // Two unshielded probes would wait >= 2 * 250 ms = 500 ms; shielded refusal finishes well under 400 ms.
    expect(elapsed).toBeLessThan(400);
    expect(slow.connected).toBe(true);
    expect(slow.disconnectReasons).toHaveLength(1);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('no late reap when another sibling closes mid-probe: slow sibling is never disconnected', async () => {
    const sid = 'sess-no-late-reap';
    const live = [];
    for (let i = 1; i <= 3; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `nlr-${i}`, reconnection: false });
      await sync(t);
      live.push(t);
    }
    // Both closingTab and slow sit behind the delay proxy so neither answers ping before closingTab closes.
    const closingTab = await openClient(delayProxyUrl, 'a', { sid, clientId: 'nlr-closing', reconnection: false });
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'nlr-slow' });
    await Promise.all([sync(closingTab), sync(slow)]);
    serverToClientDelayMs = 400;

    // 6th tab starts probing; 50 ms later closingTab closes cleanly, freeing the needed slot early.
    setTimeout(() => closingTab.disconnect(), 50);
    const tab6 = await openClient(url, 'a', { sid, clientId: 'nlr-6', reconnection: false });
    await sync(tab6);

    // Wait well past TAB_LIMIT_PROBE_MS (250 ms) + serverToClientDelayMs (400 ms): slow must stay untouched.
    await new Promise((r) => setTimeout(r, 700));
    await sync(slow);
    expect(tab6.connected).toBe(true);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(0);
    expect(slow.connected).toBe(true);
    expect(slow.disconnectReasons).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('fast sibling closes after answering alive while slow sibling is still probing → slow sibling is spared', async () => {
    const sid = 'sess-spare-under-cap';
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `sp-${i}`, reconnection: false });
      await sync(t);
      live.push(t);
    }
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'sp-slow' });
    await sync(slow);
    serverToClientDelayMs = 400;

    // Close one of the 4 fast tabs after it already answered alive (~5 ms) but before slow times out (250 ms).
    setTimeout(() => live[0].disconnect(), 50);
    const tab6 = await openClient(url, 'a', { sid, clientId: 'sp-6', reconnection: false });
    await sync(tab6);

    await new Promise((r) => setTimeout(r, 500));
    await sync(slow);
    expect(tab6.connected).toBe(true);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(0);
    expect(slow.connected).toBe(true);
    expect(slow.disconnectReasons).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('two slow siblings reaped and two newer tabs fill slots → both slow tabs reclaim without kicking original siblings', async () => {
    const sid = 'sess-two-slow';
    const live = [];
    for (let i = 1; i <= 3; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `ts-${i}`, reconnection: false });
      await sync(t);
      live.push(t);
    }
    const slow4 = await openClient(delayProxyUrl, 'a', { sid, clientId: 'ts-slow-4' });
    const slow5 = await openClient(delayProxyUrl, 'a', { sid, clientId: 'ts-slow-5' });
    await Promise.all([sync(slow4), sync(slow5)]);
    serverToClientDelayMs = 400;

    // tab6 triggers probe; both slow4 and slow5 time out and are reaped (leaving 4 active).
    const tab6 = await openClient(url, 'a', { sid, clientId: 'ts-6', reconnection: false });
    await sync(tab6);
    // Before slow4/slow5 receive their delayed close frames (~650 ms), tab7 takes the 5th slot.
    const tab7 = await openClient(url, 'a', { sid, clientId: 'ts-7', reconnection: false });
    await sync(tab7);
    expect(state.getActiveSockets('a')).toHaveLength(5);

    // Both slow tabs auto-reconnect and reclaim: both tab6 and tab7 are evicted; original 3 stay untouched.
    await until(() => slow4.connectCount >= 2 && slow5.connectCount >= 2 && !tab6.connected && !tab7.connected, 600);
    await Promise.all([sync(slow4), sync(slow5)]);

    expect(slow4.connected).toBe(true);
    expect(slow5.connected).toBe(true);
    expect(got(slow4, 'session:tab_limit')).toHaveLength(0);
    expect(got(slow5, 'session:tab_limit')).toHaveLength(0);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(1);
    expect(got(tab7, 'session:tab_limit')).toHaveLength(1);
    for (const t of live) {
      expect(t.connected).toBe(true);
      expect(t.disconnectReasons).toHaveLength(0);
    }
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('reclaim lease expires after TAB_LIMIT_RECLAIM_MS → late reconnect is refused and cap stays 5', async () => {
    const sid = 'sess-reclaim-expire';
    config.TAB_LIMIT_PROBE_MS = 120;
    config.TAB_LIMIT_RECLAIM_MS = 100;
    for (let i = 1; i <= 4; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `ex-${i}`, reconnection: false });
      await sync(t);
    }
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'ex-slow', reconnection: false });
    await sync(slow);
    serverToClientDelayMs = 250;

    const tab6 = await openClient(url, 'a', { sid, clientId: 'ex-6', reconnection: false });
    await sync(tab6);
    expect(state.getActiveSockets('a')).toHaveLength(5);

    // Wait past TAB_LIMIT_RECLAIM_MS (100 ms), then attempt a manual reconnect with the old clientId.
    await new Promise((r) => setTimeout(r, 160));
    serverToClientDelayMs = 0;
    const lateReconnect = await openClient(url, 'a', { sid, clientId: 'ex-slow', reconnect: true, reconnection: false });
    await until(() => !lateReconnect.connected);

    expect(got(lateReconnect, 'session:tab_limit')).toHaveLength(1);
    expect(tab6.connected).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('long-polling transport: slow-but-live polling tab reclaims its slot without reload', async () => {
    const sid = 'sess-slow-poll';
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `spoll-${i}`, transports: ['polling'], reconnection: false });
      await sync(t);
      live.push(t);
    }
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'spoll-slow', transports: ['polling'] });
    await sync(slow);
    serverToClientDelayMs = 400;

    const tab6 = await openClient(url, 'a', { sid, clientId: 'spoll-6', transports: ['polling'], reconnection: false });
    await until(() => slow.connectCount >= 2 && slow.connected && !tab6.connected, 700);
    await sync(slow);

    expect(slow.connected).toBe(true);
    expect(got(slow, 'session:tab_limit')).toHaveLength(0);
    expect(got(tab6, 'session:tab_limit')).toHaveLength(1);
    for (const t of live) expect(t.connected).toBe(true);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  test('aborted 6th tab + another sibling closes mid-probe → slow sibling is spared (not background-reaped under cap)', async () => {
    const sid = 'sess-abort-under-cap';
    const live = [];
    for (let i = 1; i <= 4; i++) {
      const t = await openClient(url, 'a', { sid, clientId: `au-${i}`, reconnection: false });
      await sync(t);
      live.push(t);
    }
    const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'au-slow' });
    await sync(slow);
    serverToClientDelayMs = 400;

    // 6th tab starts probing then aborts at 30 ms; live[0] closes at 60 ms, dropping session under cap (4 < 5).
    const aborting = connectClient(url, {
      auth: { uid: 'a', sid, clientId: 'au-6' },
      transports: ['websocket'], reconnection: false, forceNew: true,
    });
    clients.push(aborting);
    setTimeout(() => aborting.disconnect(), 30);
    setTimeout(() => live[0].disconnect(), 60);

    await new Promise((r) => setTimeout(r, 700));
    await sync(slow);
    expect(slow.connected).toBe(true);
    expect(slow.disconnectReasons).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(4);
  });

  test('aborted 6th tab sharing probe with concurrent 7th room reload does not pre-reap the room tab (no game:interrupted)', async () => {
    const sid = 'sess-abort-concurrent-room';
    const { room } = makeLiveGameRoom('a', 'b');
    const bTab = await openClient(url, 'b', { sid: 'sess-b-acr', clientId: 'b-1', roomPage: true, roomId: room.roomId, reconnection: false });
    const aRoomSlow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'acr-old', roomPage: true, roomId: room.roomId, reconnection: false });
    const lobbies = [];
    for (let i = 1; i <= 4; i++) {
      lobbies.push(await openClient(url, 'a', { sid, clientId: `acr-lob-${i}`, roomPage: false, page: 'lobby', reconnection: false }));
    }
    await Promise.all([sync(bTab), sync(aRoomSlow), ...lobbies.map(sync)]);
    serverToClientDelayMs = 400;

    // 6th tab enters probe FIRST, then 7th (room reload) shares the in-flight probe, then 6th aborts at 40 ms.
    const aborting = connectClient(url, {
      auth: { uid: 'a', sid, clientId: 'acr-abort' },
      transports: ['websocket'], reconnection: false, forceNew: true,
    });
    clients.push(aborting);
    await new Promise((r) => setTimeout(r, 20));
    setTimeout(() => aborting.disconnect(), 20);
    const reload = await openClient(url, 'a', { sid, clientId: 'acr-new', roomPage: true, roomId: room.roomId, reconnection: false });
    await sync(reload);
    await sync(bTab);

    expect(reload.connected).toBe(true);
    expect(got(reload, 'session:tab_limit')).toHaveLength(0);
    expect(state.disconnectTimers.has('a')).toBe(false);
    expect(got(bTab, 'game:interrupted')).toHaveLength(0);
    expect(state.getActiveSockets('a')).toHaveLength(5);
  });

  describe('who a reclaiming tab may evict, and who may probe it again', () => {
    const LOBBY = { roomPage: false, page: 'lobby', reconnection: false };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    /** 4 fast lobby tabs + 1 tab behind the delay proxy, which is slow from here on. */
    async function fourLiveOneSlow(sid, slowPlace = LOBBY, slowReconnects = true) {
      const live = [];
      for (let i = 1; i <= 4; i++) {
        const t = await openClient(url, 'a', { sid, clientId: `live-${i}`, ...LOBBY });
        await sync(t);
        live.push(t);
      }
      const slow = await openClient(delayProxyUrl, 'a', { sid, clientId: 'slow', ...slowPlace, reconnection: slowReconnects });
      await sync(slow);
      serverToClientDelayMs = 400;
      return { live, slow };
    }

    test.each(['room', 'tmatch'])('slow lobby tab never evicts the 6th tab playing a live game (%s)', async (kind) => {
      let place; let key;
      if (kind === 'room') {
        const { room } = makeLiveGameRoom('a', 'b');
        place = { roomPage: true, page: 'room', roomId: room.roomId };
        key = gameControl.roomKey(room.roomId);
      } else {
        makeLiveMatch().start();
        place = { roomPage: false, page: 'tmatch', tmatchPairingId: 'p1' };
        key = gameControl.matchKey('p1');
      }
      const bTab = await openClient(url, 'b', { sid: 'sess-b', clientId: 'b-1', ...place, reconnection: false });
      const { live, slow } = await fourLiveOneSlow('sess-rank-live');
      const playing = await openClient(url, 'a', { sid: 'sess-rank-live', clientId: 'playing', ...place, reconnection: false });
      if (kind === 'tmatch') playing.emit('tmatch:subscribe', MATCH);
      await sync(playing);
      expect(gameControl.getController(key, 'a').clientId).toBe('playing');
      bTab.log.length = 0;

      await until(() => got(slow, 'session:tab_limit').length === 1, 500);
      await sync(playing);
      await sync(bTab);
      expect(playing.connected).toBe(true);
      expect(got(playing, 'session:tab_limit')).toHaveLength(0);
      expect(got(bTab, 'game:interrupted')).toHaveLength(0);
      expect(state.disconnectTimers.has('a')).toBe(false);
      expect(tournamentState.tournamentGraceTimers.size).toBe(0);
      for (const t of live) expect(t.connected).toBe(true);
      expect(state.getActiveSockets('a')).toHaveLength(5);
    });

    test('slow spectator board tab does not evict the 6th tab playing a live game', async () => {
      const { room } = makeLiveGameRoom('a', 'b');
      const { slow } = await fourLiveOneSlow('sess-rank-watch', { roomPage: false, page: 'tmatch', tmatchPairingId: 'watched' });
      const playing = await openClient(url, 'a', {
        sid: 'sess-rank-watch', clientId: 'playing', roomPage: true, page: 'room', roomId: room.roomId, reconnection: false,
      });
      await sync(playing);
      await until(() => got(slow, 'session:tab_limit').length === 1, 500);
      expect(playing.connected).toBe(true);
      expect(state.disconnectTimers.has('a')).toBe(false);
    });

    test('a refused reclaim keeps its lease: once the board tab is replaced by a lobby tab, the slow tab gets in', async () => {
      const sid = 'sess-rank-retry';
      const { room } = makeLiveGameRoom('a', 'b');
      await fourLiveOneSlow(sid, LOBBY, false);
      const playing = await openClient(url, 'a', { sid, clientId: 'playing', roomPage: true, page: 'room', roomId: room.roomId, reconnection: false });
      await sync(playing);
      const refused = await openClient(url, 'a', { sid, clientId: 'slow', reconnect: true, ...LOBBY });
      await until(() => !refused.connected);
      playing.disconnect();
      await until(() => state.getActiveSockets('a').length === 4);
      const newer = await openClient(url, 'a', { sid, clientId: 'newer', ...LOBBY });
      await sync(newer);
      const back = await openClient(url, 'a', { sid, clientId: 'slow', reconnect: true, ...LOBBY });
      await until(() => !newer.connected);
      await sync(back);
      expect(back.connected).toBe(true);
      expect(state.getActiveSockets('a')).toHaveLength(5);
    });

    test('the evicted tab retries after the shield ran out: the still-slow tab is not reaped again', async () => {
      const sid = 'sess-no-loop';
      config.TAB_LIMIT_RECLAIM_SHIELD_MS = 50;
      const { slow } = await fourLiveOneSlow(sid);
      const tab6 = await openClient(url, 'a', { sid, clientId: 'tab-6', ...LOBBY });
      await until(() => slow.connectCount >= 2 && slow.connected && !tab6.connected, 600);
      await wait(100);

      for (let i = 0; i < 2; i++) {
        const retry = await openClient(url, 'a', { sid, clientId: 'tab-6', reconnect: true, ...LOBBY });
        await until(() => !retry.connected);
        expect(got(retry, 'session:me')).toHaveLength(0); // never admitted, so the client's retry count is not reset
        expect(got(retry, 'session:tab_limit')).toHaveLength(1);
      }
      await wait(500); // a wrong reap would reach the slow tab by now
      expect(slow.disconnectReasons).toHaveLength(1);
      expect(slow.connected).toBe(true);

      // An ordinary drop and return keeps that exemption.
      slow.io.engine.close();
      await until(() => slow.connectCount >= 3 && slow.connected, 600);
      const late = await openClient(url, 'a', { sid, clientId: 'tab-6', reconnect: true, ...LOBBY });
      await until(() => !late.connected);
      expect(got(late, 'session:me')).toHaveLength(0);
      expect(state.getActiveSockets('a')).toHaveLength(5);
    });

    test('a senior tab that dropped and returned is still senior: the newer tab is evicted', async () => {
      const sid = 'sess-senior-blip';
      const { live } = await fourLiveOneSlow(sid, LOBBY, false);
      const tab6 = await openClient(url, 'a', { sid, clientId: 'tab-6', ...LOBBY });
      await sync(tab6);
      tab6.disconnect();
      await until(() => state.getActiveSockets('a').length === 4);
      const newer = await openClient(url, 'a', { sid, clientId: 'newer', ...LOBBY });
      await sync(newer);
      live[0].io.engine.close();
      await until(() => state.getActiveSockets('a').length === 4);
      const senior = await openClient(url, 'a', { sid, clientId: 'live-1', reconnect: true, ...LOBBY });
      await sync(senior);

      const back = await openClient(url, 'a', { sid, clientId: 'slow', reconnect: true, ...LOBBY });
      await until(() => !newer.connected);
      await sync(back);
      await sync(senior);
      expect(senior.connected).toBe(true);
      expect(got(senior, 'session:tab_limit')).toHaveLength(0);
      expect(got(newer, 'session:tab_limit')).toHaveLength(1);
      expect(state.getActiveSockets('a')).toHaveLength(5);
    });
  });
});
