'use strict';

/**
 * socket-event-rate-limit.test.js — #528 per-socket token buckets (server/socket/event-rate-limit.js)
 * and their wiring in SocketHandler's wrappedOn. Connection harness mirrors SocketHandler.test.js.
 */

const mockRoomManager = {
  on: jest.fn(),
  getRoom: jest.fn(() => null),
  getRoomByUser: jest.fn(() => null),
  listRooms: jest.fn(() => []),
  getRoomIdByUser: jest.fn(() => null),
};
jest.mock('../managers/RoomManager', () => mockRoomManager);
jest.mock('../config', () => ({ MAX_EVENTS_PER_SECOND: 50 }));
jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/handlers/LobbyHandler', () => ({ register: jest.fn() }));
jest.mock('../socket/handlers/RoomHandler', () => ({ register: jest.fn() }));
jest.mock('../socket/handlers/GameHandler', () => ({ register: jest.fn() }));
jest.mock('../socket/handlers/ChatHandler', () => ({ register: jest.fn() }));
jest.mock('../socket/handlers/DisconnectHandler', () => ({
  cancelDisconnectGrace: jest.fn(() => false),
  cancelEmptyRoomGrace: jest.fn(() => false),
  cancelSpectatorGrace: jest.fn(() => false),
  handleDisconnect: jest.fn(),
}));
jest.mock('../socket/handlers/TournamentHandler', () => ({ init: jest.fn(), register: jest.fn() }));
jest.mock('../socket/handlers/TournamentMatchHandler', () => ({ register: jest.fn(), resyncOnConnect: jest.fn() }));
jest.mock('../managers/ChatHandler', () => ({ cleanupUser: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ register: jest.fn(), scheduleHomeUpdate: jest.fn() }));

const logger = require('../utils/logger');
const { clearSockets } = require('../socket/state');
const { init } = require('../socket/SocketHandler');
const { metrics } = require('../utils/metrics');
const { createEventLimiter, bucketOf, BUCKETS } = require('../socket/event-rate-limit');

// ── limiter unit ───────────────────────────────────────────────────────────

describe('createEventLimiter (token bucket)', () => {
  const clock = () => { let t = 1e6; const now = () => t; now.advance = (ms) => { t += ms; }; return now; };

  test.each(Object.entries(BUCKETS))('bucket %s: exactly `capacity` at once, then refused', (name, { capacity }) => {
    const event = { move: 'game:move', offer: 'game:draw_offer', create: 'room:create', detach: 'room:detach', default: 'room:sit' }[name];
    const lim = createEventLimiter({ now: clock() });
    for (let i = 0; i < capacity; i++) expect(lim.take(event)).toBeNull();
    expect(lim.take(event)).toBe(name);
  });

  test('refills at perSec: one token comes back after 1000/perSec ms, not before', () => {
    const now = clock();
    const lim = createEventLimiter({ now });
    for (let i = 0; i < BUCKETS.move.capacity; i++) lim.take('game:move');
    const step = 1000 / BUCKETS.move.perSec;
    now.advance(step - 1);
    expect(lim.take('game:move')).toBe('move');
    now.advance(1);
    expect(lim.take('game:move')).toBeNull();
    expect(lim.take('game:move')).toBe('move');
  });

  test('refill is capped at capacity after a long idle', () => {
    const now = clock();
    const lim = createEventLimiter({ now });
    now.advance(3600 * 1000);
    let ok = 0;
    while (lim.take('room:sit') === null) ok++;
    expect(ok).toBe(BUCKETS.default.capacity);
  });

  test('game:move, game:move2, tmatch:move and tmatch:move2 share one bucket (alternating cannot double it)', () => {
    const lim = createEventLimiter({ now: clock() });
    const evs = ['game:move', 'game:move2', 'tmatch:move', 'tmatch:move2']; // #560: tmatch:move2 was 'default'
    let ok = 0;
    for (let i = 0; i < 100 && lim.take(evs[i % 4]) === null; i++) ok++;
    expect(ok).toBe(BUCKETS.move.capacity);
  });

  test('buckets are independent: exhausting offers leaves moves untouched', () => {
    const lim = createEventLimiter({ now: clock() });
    while (lim.take('game:draw_offer') === null);
    expect(lim.take('game:move')).toBeNull();
  });

  test.each([
    'disconnect', 'disconnecting', 'error', 'net:ping', 'engine:line', 'engine:request',
    'chat:message', 'tmatch:chat_message', 'room:react', 'private_message:send', 'lobby:online_query', 'lobby:rooms_query',
  ])('%s is exempt (never limited here)', (event) => {
    expect(bucketOf(event)).toBeNull();
    const lim = createEventLimiter({ now: clock() });
    for (let i = 0; i < 500; i++) expect(lim.take(event)).toBeNull();
  });

  test('an unlisted event (e.g. a dynamic tournament pairing action) falls in the default bucket', () => {
    expect(bucketOf('tournament:pairing_ready')).toBe('default');
  });
});

// ── wiring in SocketHandler wrappedOn ──────────────────────────────────────

function makeIo() {
  const io = {
    _connectionHandler: null,
    sockets: { sockets: new Map() },
    engine: { on: jest.fn() },
    use: jest.fn(),
    on: jest.fn((event, cb) => { if (event === 'connection') io._connectionHandler = cb; }),
    to: jest.fn(() => ({ emit: jest.fn() })),
  };
  return io;
}

function connect(io, id = 's1', userId = 'u1') {
  const socket = {
    id,
    user: { userId, displayName: 'User' },
    handshake: { auth: {} },
    _listeners: {},
    _emitted: [],
    join: jest.fn(),
    leave: jest.fn(),
    emit: jest.fn(function (event, data) { this._emitted.push({ event, data }); }),
    on: jest.fn(function (event, cb) { (this._listeners[event] = this._listeners[event] || []).push(cb); }),
    disconnect: jest.fn(function () { this.disconnected = true; }),
  };
  io.sockets.sockets.set(id, socket);
  io._connectionHandler(socket);
  return socket;
}

/** Register a handler through the wrapped socket.on and return a function that fires one packet. */
function listen(socket, event, handler = jest.fn()) {
  socket.on(event, handler);
  const wrapped = socket._listeners[event][socket._listeners[event].length - 1];
  return { handler, fire: (...args) => wrapped(...args) };
}

const limitErrors = (socket) => socket._emitted.filter((e) => e.event === 'room:error' && e.data.code === 'RATE_LIMITED');

let io;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  clearSockets();
  io = makeIo();
  init(io);
});
afterEach(() => jest.useRealTimers());

describe('wrappedOn rate limit (#528)', () => {
  test('a move burst is cut: past capacity the handler is not called and the ack gets RATE_LIMITED', () => {
    const socket = connect(io);
    const { handler, fire } = listen(socket, 'game:move');
    const acks = [];
    for (let i = 0; i < BUCKETS.move.capacity + 5; i++) fire({ x: i, y: 0, moveId: `m${i}` }, (r) => acks.push(r));
    expect(handler).toHaveBeenCalledTimes(BUCKETS.move.capacity);
    expect(acks).toHaveLength(5);
    for (const a of acks) expect(a).toMatchObject({ ok: false, code: 'RATE_LIMITED', error: expect.any(String) });
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  test('no ack: over-limit events are dropped with ONE room:error per bucket per second, never a disconnect', () => {
    const socket = connect(io);
    const { handler, fire } = listen(socket, 'game:draw_offer');
    for (let i = 0; i < 40; i++) fire({});
    expect(handler).toHaveBeenCalledTimes(BUCKETS.offer.capacity);
    expect(limitErrors(socket)).toHaveLength(1);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    fire({}); fire({}); // a token may have refilled (0.2/s → no); either way at most one more notice
    expect(limitErrors(socket)).toHaveLength(2);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  test('normal fast play passes: 200 moves at 2/s (both players\' pace from one socket) are never refused', () => {
    const socket = connect(io);
    const { handler, fire } = listen(socket, 'game:move2');
    const ack = jest.fn();
    for (let i = 0; i < 200; i++) { fire([i, 0, `m${i}`], ack); jest.advanceTimersByTime(500); }
    expect(handler).toHaveBeenCalledTimes(200);
    expect(ack).not.toHaveBeenCalled(); // handler is a mock: any ack call would be the limiter's
  });

  test('a same-moveId retry after the 5 s client ack timeout passes even right after a burst', () => {
    const socket = connect(io);
    const { handler, fire } = listen(socket, 'game:move');
    for (let i = 0; i < BUCKETS.move.capacity; i++) fire({ x: i, y: 1, moveId: `b${i}` }, jest.fn());
    jest.advanceTimersByTime(5000);
    const ack = jest.fn();
    fire({ x: 9, y: 9, moveId: 'b9' }, ack);
    expect(handler).toHaveBeenCalledTimes(BUCKETS.move.capacity + 1);
    expect(ack).not.toHaveBeenCalled();
  });

  test('budgets are per socket: one flooding socket does not limit another user', () => {
    const a = connect(io, 'sa', 'ua');
    const b = connect(io, 'sb', 'ub');
    const fa = listen(a, 'room:create');
    const fb = listen(b, 'room:create');
    for (let i = 0; i < 20; i++) fa.fire({});
    fb.fire({});
    expect(fb.handler).toHaveBeenCalledTimes(1);
  });

  test('a refused event increments the socketRateLimited counter', () => {
    const socket = connect(io);
    const before = metrics.snapshot().socketRateLimited;
    const { fire } = listen(socket, 'room:create');
    for (let i = 0; i < BUCKETS.create.capacity + 3; i++) fire({});
    expect(metrics.snapshot().socketRateLimited - before).toBe(3);
  });

  test('#435 still holds for allowed events: a non-object payload is coerced to {}', () => {
    const socket = connect(io);
    const { handler, fire } = listen(socket, 'room:sit');
    fire('junk', jest.fn());
    expect(handler.mock.calls[0][0]).toEqual({});
  });

  test('exempt events (chat, engine output) are never touched by the bucket', () => {
    const socket = connect(io);
    const chat = listen(socket, 'chat:message');
    const line = listen(socket, 'engine:line');
    for (let i = 0; i < 100; i++) { chat.fire({ text: 'x' }); line.fire({}); }
    expect(chat.handler).toHaveBeenCalledTimes(100);
    expect(line.handler).toHaveBeenCalledTimes(100);
    expect(limitErrors(socket)).toHaveLength(0);
  });
});
