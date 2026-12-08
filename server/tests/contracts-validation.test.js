'use strict';

/**
 * contracts-validation.test.js — Unit tests for F579 boundary validation:
 *   - server/contracts/http.js (`validateBody`, `validateQuery`, 400 error shape)
 *   - server/contracts/socket.js (`onValidated`, `bad_payload` ack, missing-ack safety)
 *   - server/contracts/rankings.js (`rankingsQuerySchema` coercion, defaults, clamps, rejections)
 *   - server/contracts/room.js + RoomHandler (`room:leave`, `room:detach`, `room:take_control`)
 */

const express = require('express');
const http = require('http');
const { z } = require('zod');

const {
  BAD_PAYLOAD_CODE,
  BAD_PAYLOAD_MESSAGE,
  validateBody,
  validateQuery,
} = require('../contracts/http');
const { BAD_PAYLOAD_ACK, onValidated } = require('../contracts/socket');
const { rankingsQuerySchema } = require('../contracts/rankings');
const {
  roomLeaveSchema,
  roomDetachSchema,
  roomTakeControlSchema,
} = require('../contracts/room');

// ---------------------------------------------------------------------------
// 1. Express helpers: validateBody & validateQuery
// ---------------------------------------------------------------------------
describe('contracts/http — validateBody & validateQuery', () => {
  let server;
  let base;

  const bodySchema = z.object({
    name: z.string().min(1),
    count: z.coerce.number().int().min(1).default(1),
  });

  const querySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    tag: z.string().min(1).optional(),
  });

  const handlerCalls = { body: [], query: [] };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.post('/items', validateBody(bodySchema), (req, res) => {
      handlerCalls.body.push({ validatedBody: req.validatedBody, body: req.body });
      res.status(201).json({ ok: true, data: req.validatedBody });
    });
    app.get('/items', validateQuery(querySchema), (req, res) => {
      handlerCalls.query.push({ validatedQuery: req.validatedQuery, rawQuery: req.query });
      res.json({ ok: true, data: req.validatedQuery });
    });
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => new Promise((r) => server.close(r)));
  beforeEach(() => { handlerCalls.body = []; handlerCalls.query = []; });

  function request(method, path, payload) {
    return new Promise((resolve, reject) => {
      const data = payload !== undefined ? JSON.stringify(payload) : null;
      const req = http.request(base + path, {
        method,
        headers: data !== null
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
          : {},
      }, (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : null }));
      });
      req.on('error', reject);
      if (data !== null) req.write(data);
      req.end();
    });
  }

  test('validateBody passes valid payload, coerces/defaults, and strips extra keys', async () => {
    const res = await request('POST', '/items', { name: 'alpha', count: '3', extra: 'drop-me' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true, data: { name: 'alpha', count: 3 } });
    expect(handlerCalls.body).toHaveLength(1);
    expect(handlerCalls.body[0].body).toEqual({ name: 'alpha', count: 3 });
  });

  test('validateBody rejects invalid payload with 400 + stable error shape and blocks handler', async () => {
    const res = await request('POST', '/items', { name: '', count: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: BAD_PAYLOAD_MESSAGE,
      code: BAD_PAYLOAD_CODE,
      issues: expect.arrayContaining([
        expect.objectContaining({ path: 'name', message: expect.any(String) }),
        expect.objectContaining({ path: 'count', message: expect.any(String) }),
      ]),
    });
    expect(handlerCalls.body).toHaveLength(0);
  });

  test('validateQuery passes valid query, stores on req.validatedQuery, leaves raw req.query intact', async () => {
    const res = await request('GET', '/items?page=4&tag=caro');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, data: { page: 4, tag: 'caro' } });
    expect(handlerCalls.query).toHaveLength(1);
    expect(handlerCalls.query[0].rawQuery).toEqual({ page: '4', tag: 'caro' });
  });

  test('validateQuery rejects invalid query with 400 + stable error shape and blocks handler', async () => {
    const res = await request('GET', '/items?page=0');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(BAD_PAYLOAD_CODE);
    expect(res.body.error).toBe(BAD_PAYLOAD_MESSAGE);
    expect(res.body.issues).toEqual([expect.objectContaining({ path: 'page', message: expect.any(String) })]);
    expect(handlerCalls.query).toHaveLength(0);
  });

  test('validateQuery handles missing req.query safely when invoked directly', () => {
    const mw = validateQuery(querySchema);
    const req = {};
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();
    mw(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.validatedQuery).toEqual({ page: 1 });
  });
});

// ---------------------------------------------------------------------------
// 2. Socket helper: onValidated
// ---------------------------------------------------------------------------
describe('contracts/socket — onValidated', () => {
  function makeMockSocket() {
    const handlers = {};
    return {
      handlers,
      on: jest.fn((ev, fn) => { handlers[ev] = fn; }),
    };
  }

  const schema = z.strictObject({ id: z.string().min(1) });

  test('valid payload passes parsed data and ack callback to handler', () => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    const ack = jest.fn();
    onValidated(socket, 'demo:event', schema, handler);

    socket.handlers['demo:event']({ id: 'abc' }, ack);
    expect(handler).toHaveBeenCalledWith({ id: 'abc' }, ack);
    expect(ack).not.toHaveBeenCalled();
  });

  test('valid payload without ack passes undefined ack and does not throw', () => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    onValidated(socket, 'demo:event', schema, handler);

    expect(() => socket.handlers['demo:event']({ id: 'abc' })).not.toThrow();
    expect(handler).toHaveBeenCalledWith({ id: 'abc' }, undefined);
  });

  test('non-function second arg is ignored as ack', () => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    onValidated(socket, 'demo:event', schema, handler);

    socket.handlers['demo:event']({ id: 'abc' }, 'not-a-fn');
    expect(handler).toHaveBeenCalledWith({ id: 'abc' }, undefined);
  });

  test.each([
    ['undefined', undefined],
    ['null', null],
    ['primitive string', 'abc'],
    ['array', ['abc']],
    ['missing field', {}],
    ['wrong type', { id: 123 }],
    ['unexpected key', { id: 'abc', extra: true }],
  ])('bad payload (%s) with ack replies { ok: false, error: "bad_payload" } and skips handler', (_label, bad) => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    const ack = jest.fn();
    onValidated(socket, 'demo:event', schema, handler);

    socket.handlers['demo:event'](bad, ack);
    expect(handler).not.toHaveBeenCalled();
    expect(ack).toHaveBeenCalledTimes(1);
    expect(ack).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
  });

  test.each([
    ['undefined', undefined],
    ['null', null],
    ['string', 'bad'],
    ['wrong field type', { id: 42 }],
  ])('bad payload (%s) with missing ack drops silently and never throws', (_label, bad) => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    onValidated(socket, 'demo:event', schema, handler);

    expect(() => socket.handlers['demo:event'](bad)).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });

  test('emit with only an ack function (no payload) extracts ack and validates undefined payload', () => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    const ack = jest.fn();
    onValidated(socket, 'demo:opt', roomLeaveSchema, handler);

    socket.handlers['demo:opt'](ack);
    expect(handler).toHaveBeenCalledWith(undefined, ack);

    const reqHandler = jest.fn();
    const reqAck = jest.fn();
    onValidated(socket, 'demo:req', schema, reqHandler);
    socket.handlers['demo:req'](reqAck);
    expect(reqHandler).not.toHaveBeenCalled();
    expect(reqAck).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
  });

  test('throwing ack or throwing schema transform never escapes onValidated', () => {
    const socket = makeMockSocket();
    const handler = jest.fn();
    const throwingSchema = z.any().transform(() => { throw new Error('boom'); });
    onValidated(socket, 'demo:boom', throwingSchema, handler);

    const ack = jest.fn(() => { throw new Error('ack-boom'); });
    expect(() => socket.handlers['demo:boom']({}, ack)).not.toThrow();
    expect(ack).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
    expect(handler).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 3. Rankings query contract: defaults, clamps, and invalid inputs
// ---------------------------------------------------------------------------
describe('contracts/rankings — rankingsQuerySchema', () => {
  test.each([
    ['empty query', {}, { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' }],
    ['blank strings', { category: '', page: '', limit: '  ', q: '   ', scope: '' }, { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' }],
    ['known category + scope', { category: 'renju', scope: 'vn', page: '3', limit: '25', q: '  alice  ' }, { category: 'renju', page: 3, limit: 25, q: 'alice', scope: 'vn' }],
    ['unknown category & scope fall back', { category: 'nope', scope: 'zz' }, { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' }],
    ['page clamped >= 1', { page: '-5' }, { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' }],
    ['page 0 → default 1', { page: '0' }, { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' }],
    ['page fractional truncated', { page: '2.9' }, { category: 'freestyle', page: 2, limit: 50, q: '', scope: 'all' }],
    ['limit 0 → default 50', { limit: '0' }, { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' }],
    ['limit negative → clamped 1', { limit: '-10' }, { category: 'freestyle', page: 1, limit: 1, q: '', scope: 'all' }],
    ['limit > 100 → clamped 100', { limit: '500' }, { category: 'freestyle', page: 1, limit: 100, q: '', scope: 'all' }],
    ['q sliced to 30 chars after trim', { q: '  ' + 'a'.repeat(40) + '  ' }, { category: 'freestyle', page: 1, limit: 50, q: 'a'.repeat(30), scope: 'all' }],
    ['extra query params stripped', { category: 'caro', utm_source: 'share' }, { category: 'caro', page: 1, limit: 50, q: '', scope: 'all' }],
  ])('valid: %s', (_label, input, expected) => {
    const parsed = rankingsQuerySchema.safeParse(input);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual(expected);
  });

  // F579 fix: queries accepted before F579 must not start failing (todo Don't); each case = old route arithmetic.
  const D = { category: 'freestyle', page: 1, limit: 50, q: '', scope: 'all' };
  test.each([
    ['non-numeric page → 1', { page: 'abc' }, { ...D }],
    ['numeric-prefix page parsed like parseInt', { page: '2abc' }, { ...D, page: 2 }],
    ['Infinity page → 1', { page: 'Infinity' }, { ...D }],
    ['array page → first element', { page: ['3', '2'] }, { ...D, page: 3 }],
    ['non-numeric limit → 50', { limit: 'xyz' }, { ...D }],
    ['object limit → 50', { limit: { a: '10' } }, { ...D }],
    ['boolean limit → 50', { limit: true }, { ...D }],
    ['array category → default', { category: ['freestyle', 'caro'] }, { ...D }],
    ['array scope → all', { scope: ['vn', 'club'] }, { ...D }],
    ['array q → empty', { q: ['a', 'b'] }, { ...D }],
  ])('never rejects, falls back like pre-F579: %s', (_label, input, expected) => {
    const parsed = rankingsQuerySchema.safeParse(input);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// 4. Room contracts + RoomHandler unit tests (enter/detach/leave/take_control)
// ---------------------------------------------------------------------------
describe('contracts/room + RoomHandler — leave, detach, take_control validation', () => {
  const mockRoomManager = {
    getRoomIdByUser: jest.fn(() => 'r1'),
    getRoom: jest.fn(() => null),
    leaveRoom: jest.fn(() => ({ room: null, destroyed: true, hostTransferred: false })),
  };
  const mockDisconnectHandler = {
    handleDetach: jest.fn(),
    dropGrace: jest.fn(),
  };
  const mockGameControl = {
    roomKey: (id) => `room:${id}`,
    hasOtherController: jest.fn(() => false),
    clearUserFromBoard: jest.fn(),
    clearBoard: jest.fn(),
    takeOver: jest.fn(() => ({ ok: true, prev: null })),
    emitRoomControl: jest.fn(),
  };

  let RoomHandler;

  beforeAll(() => {
    jest.isolateModules(() => {
      jest.doMock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));
      jest.doMock('../managers/RoomManager', () => mockRoomManager);
      jest.doMock('../socket/handlers/DisconnectHandler', () => mockDisconnectHandler);
      jest.doMock('../socket/game-control', () => mockGameControl);
      jest.doMock('../socket/attachments', () => ({ detachRoom: jest.fn(), isInRoom: jest.fn(() => false) }));
      jest.doMock('../socket/state', () => ({
        broadcastLobbyUpdate: jest.fn(),
        broadcastRoomUpdate: jest.fn(),
        cleanupRoomTimer: jest.fn(),
        cleanupReadyTimer: jest.fn(),
        findSocketsByUserId: jest.fn(() => []),
        isSocketActive: jest.fn(() => true),
        clearReadyState: jest.fn(),
        handleReadyClick: jest.fn(),
        setSocketPresence: jest.fn(),
      }));
      RoomHandler = require('../socket/handlers/RoomHandler');
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockRoomManager.getRoomIdByUser.mockReturnValue('r1');
    mockGameControl.takeOver.mockReturnValue({ ok: true, prev: null });
  });

  function setupSocket() {
    const handlers = {};
    const socket = {
      id: 'sock-1',
      user: { userId: 'u1', displayName: 'Alice', isGuest: false },
      handlers,
      on: jest.fn((ev, fn) => { handlers[ev] = fn; }),
      emit: jest.fn(),
      leave: jest.fn(),
    };
    const io = { to: jest.fn(() => ({ emit: jest.fn() })) };
    RoomHandler.register(io, socket);
    return { io, socket, handlers };
  }

  test('room:leave accepts empty / undefined payload and rejects bad payloads (ack or drop)', () => {
    const { handlers } = setupSocket();

    const ack = jest.fn();
    handlers['room:leave']({ unexpected: true }, ack);
    expect(ack).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
    expect(mockRoomManager.leaveRoom).not.toHaveBeenCalled();

    expect(() => handlers['room:leave']('bad')).not.toThrow();
    expect(mockRoomManager.leaveRoom).not.toHaveBeenCalled();

    handlers['room:leave']();
    expect(mockRoomManager.leaveRoom).toHaveBeenCalledWith('u1');

    mockRoomManager.leaveRoom.mockClear();
    handlers['room:leave']({});
    expect(mockRoomManager.leaveRoom).toHaveBeenCalledWith('u1');
  });

  test('room:detach accepts empty / undefined payload and rejects bad payloads (ack or drop)', () => {
    const { io, socket, handlers } = setupSocket();

    const ack = jest.fn();
    handlers['room:detach']({ bogus: 1 }, ack);
    expect(ack).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
    expect(mockDisconnectHandler.handleDetach).not.toHaveBeenCalled();

    expect(() => handlers['room:detach']([1, 2])).not.toThrow();
    expect(mockDisconnectHandler.handleDetach).not.toHaveBeenCalled();

    handlers['room:detach']();
    expect(mockDisconnectHandler.handleDetach).toHaveBeenCalledWith(io, socket);
  });

  test('room:take_control validates { roomId? }, acks bad_payload, and tolerates missing ack', () => {
    const { handlers } = setupSocket();

    const badAck = jest.fn();
    handlers['room:take_control']({ roomId: 123 }, badAck);
    expect(badAck).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
    expect(mockGameControl.takeOver).not.toHaveBeenCalled();

    expect(() => handlers['room:take_control']({ roomId: 123 })).not.toThrow();
    expect(mockGameControl.takeOver).not.toHaveBeenCalled();

    const okAck = jest.fn();
    handlers['room:take_control']({ roomId: 'r1' }, okAck);
    expect(mockGameControl.takeOver).toHaveBeenCalledWith('room:r1', 'u1', expect.any(Object));
    expect(okAck).toHaveBeenCalledWith({ ok: true, roomId: 'r1' });

    // Valid call without ack callback (pre-#152 / fire-and-forget caller)
    mockGameControl.takeOver.mockClear();
    expect(() => handlers['room:take_control']({})).not.toThrow();
    expect(mockGameControl.takeOver).toHaveBeenCalledTimes(1);
  });

  test('exported room schemas match expected accept/reject contract', () => {
    expect(roomLeaveSchema.safeParse(undefined).success).toBe(true);
    expect(roomLeaveSchema.safeParse({}).success).toBe(true);
    expect(roomLeaveSchema.safeParse({ a: 1 }).success).toBe(false);
    expect(roomDetachSchema.safeParse(undefined).success).toBe(true);
    expect(roomDetachSchema.safeParse({ a: 1 }).success).toBe(false);
    expect(roomTakeControlSchema.safeParse(undefined).data).toEqual({});
    expect(roomTakeControlSchema.safeParse({ roomId: 'r1' }).data).toEqual({ roomId: 'r1' });
    expect(roomTakeControlSchema.safeParse({ roomId: 99 }).success).toBe(false);
  });
});
