'use strict';

/**
 * F582 slice 1: ChatHandler (chat:message, room:react), PrivateChatHandler (private_message:send),
 * EngineHandler (engine:*) behave exactly as before with odd payloads and a missing ack.
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock('../managers/RoomManager', () => ({ getRoomIdByUser: jest.fn(), getRoom: jest.fn(() => ({})) }));
jest.mock('../managers/ChatHandler', () => ({ handleMessage: jest.fn(), handleReaction: jest.fn(), sanitize: (t) => String(t) }));

const roomManager = require('../managers/RoomManager');
const chatManager = require('../managers/ChatHandler');
const ChatHandler = require('../socket/handlers/ChatHandler');
const PrivateChatHandler = require('../socket/handlers/PrivateChatHandler');
const EngineHandler = require('../socket/handlers/EngineHandler');
const { ENGINE_OWNER_IDS } = require('../config');

function mkSocket(userId = 'u1') {
  const h = {};
  return { id: 's-' + userId, connected: true, user: { userId, displayName: 'A', isGuest: false }, on: (e, cb) => { h[e] = cb; }, emit: jest.fn(), h };
}

beforeEach(() => {
  jest.clearAllMocks();
  ChatHandler._seenCids.clear();
  roomManager.getRoomIdByUser.mockReturnValue('R1');
});

describe('chat:message', () => {
  test('valid payload: delivered and acked', () => {
    const s = mkSocket(); ChatHandler.register({}, s);
    const ack = jest.fn();
    s.h['chat:message']({ text: 'hi', cid: 'c1' }, ack);
    expect(chatManager.handleMessage).toHaveBeenCalledWith({}, s, 'R1', 'hi');
    expect(ack).toHaveBeenCalledWith({ ok: true });
  });

  test.each([[[]], [['x']], [{}], [{ text: 5 }]])('odd payload %j: still handled, text falls back to ""/raw', (p) => {
    const s = mkSocket(); ChatHandler.register({}, s);
    const ack = jest.fn();
    s.h['chat:message'](p, ack);
    expect(chatManager.handleMessage).toHaveBeenCalledTimes(1);
    expect(chatManager.handleMessage.mock.calls[0][3]).toBe(p.text || '');
    expect(ack).toHaveBeenCalledWith({ ok: true });
  });

  test('missing ack does not throw (delivered)', () => {
    const s = mkSocket(); ChatHandler.register({}, s);
    expect(() => s.h['chat:message']({ text: 'hi' })).not.toThrow();
    expect(chatManager.handleMessage).toHaveBeenCalledTimes(1);
  });

  test('not in a room: chat:error wire code kept, ack {ok:false}', () => {
    roomManager.getRoomIdByUser.mockReturnValue(null);
    const s = mkSocket(); ChatHandler.register({}, s);
    const ack = jest.fn();
    s.h['chat:message']({ text: 'hi' }, ack);
    expect(s.emit).toHaveBeenCalledWith('chat:error', expect.objectContaining({ code: 'MUST_BE_IN_ROOM_TO_CHAT' }));
    expect(ack).toHaveBeenCalledWith({ ok: false });
    expect(() => s.h['chat:message']({ text: 'hi' })).not.toThrow();
  });
});

describe('room:react', () => {
  test('valid kind forwarded; odd payload gives undefined kind', () => {
    const s = mkSocket(); ChatHandler.register({}, s);
    s.h['room:react']({ kind: 'heart' });
    expect(chatManager.handleReaction).toHaveBeenLastCalledWith(s, 'R1', 'heart');
    s.h['room:react']([]);
    expect(chatManager.handleReaction).toHaveBeenLastCalledWith(s, 'R1', undefined);
  });
});

describe('private_message:send', () => {
  test('missing / non-string recipient → MISSING_RECIPIENT, self → CANNOT_CHAT_SELF (codes unchanged)', () => {
    const s = mkSocket('u1'); PrivateChatHandler.register({}, s);
    for (const p of [undefined, [], {}, { toUserId: 5 }]) s.h['private_message:send'](p);
    expect(s.emit.mock.calls.filter(([e, d]) => e === 'private_message:error' && d.code === 'MISSING_RECIPIENT')).toHaveLength(4);
    s.h['private_message:send']({ toUserId: 'u1', text: 'x' });
    expect(s.emit).toHaveBeenLastCalledWith('private_message:error', { code: 'CANNOT_CHAT_SELF' });
  });

  test('missing ack / extra args never throw', () => {
    const s = mkSocket('u1'); PrivateChatHandler.register({}, s);
    expect(() => s.h['private_message:send']({ toUserId: 'nobody', text: 'hi' })).not.toThrow();
    expect(() => s.h['private_message:send']({ toUserId: 'nobody', text: 'hi' }, () => {})).not.toThrow();
  });
});

describe('engine:* sockets', () => {
  beforeEach(() => { EngineHandler._reset(); ENGINE_OWNER_IDS.add('u1'); });
  afterAll(() => { EngineHandler._reset(); ENGINE_OWNER_IDS.clear(); });

  test('engine:request with leases disabled: DISABLED ack; missing ack does not throw', async () => {
    EngineHandler._configure({ enabled: false });
    const s = mkSocket(); EngineHandler.register({}, s);
    const ack = jest.fn();
    await s.h['engine:request']({ purpose: 'hint' }, ack);
    expect(ack).toHaveBeenCalledWith({ ok: false, code: expect.stringMatching(/DISABLED/) });
    expect(() => s.h['engine:request']({ purpose: 'hint' })).not.toThrow();
  });

  test.each([[[]], [{}], [{ purpose: 7 }], [{ purpose: 'nope' }]])('engine:request odd payload %j → UNKNOWN_PURPOSE ack, not bad_payload', async (p) => {
    EngineHandler._configure({ enabled: true });
    const s = mkSocket(); EngineHandler.register({}, s);
    const ack = jest.fn();
    await s.h['engine:request'](p, ack);
    expect(ack).toHaveBeenCalledWith({ ok: false, code: expect.stringMatching(/UNKNOWN_PURPOSE/) });
  });

  test.each(['engine:ready', 'engine:event', 'engine:done', 'engine:error'])('%s: garbage / foreign lease is ignored silently', (ev) => {
    const s = mkSocket(); EngineHandler.register({}, s);
    for (const p of [undefined, [], {}, { leaseId: 5 }, { leaseId: 'ghost', jobId: 1 }]) {
      expect(() => s.h[ev](p)).not.toThrow();
    }
    expect(s.emit).not.toHaveBeenCalled();
  });
});
