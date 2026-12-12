'use strict';

/**
 * F582 slice 2: GameHandler (non-move events), TournamentHandler, TournamentMatchHandler keep today's
 * behaviour for odd / missing payloads and a missing ack (no payload accepted before F582 is rejected).
 * game:move2 / tmatch:move2 are deliberately NOT wrapped (#522) and not exercised here.
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock('../db/database', () => ({ saveGame: jest.fn() }));
jest.mock('../managers/RoomManager', () => ({ getRoomByUser: jest.fn(() => null) }));
const mockTM = { getTournament: jest.fn(() => null), getPairing: jest.fn(), pendingAssignmentsFor: jest.fn(() => []), createTournament: jest.fn(() => ({ error: 'm', code: 'X' })) };
jest.mock('../managers/tournament/TournamentManager', () => mockTM);
jest.mock('../managers/tournament/detail-payload', () => ({ buildTournamentDetail: jest.fn() }));
jest.mock('../managers/ChatHandler', () => ({ handleMessage: jest.fn() }));
jest.mock('../socket/state', () => ({
  findSocketsByUserId: jest.fn(() => []), getActiveSockets: jest.fn(() => []), isSocketAway: jest.fn(() => false),
  drainState: { draining: false }, timerMap: new Map(),
  broadcastLobbyUpdate: jest.fn(), broadcastRoomUpdate: jest.fn(), cleanupRoomTimer: jest.fn(), cleanupReadyTimer: jest.fn(),
}));

const GameHandler = require('../socket/handlers/GameHandler');
const TournamentHandler = require('../socket/handlers/TournamentHandler');
const TournamentMatchHandler = require('../socket/handlers/TournamentMatchHandler');
const { BAD_PAYLOAD_ACK } = require('../contracts/socket');
const { onValidated } = require('../contracts/socket');
const { z } = require('zod');

function mkSocket(userId = 'u1') {
  const h = {};
  return {
    id: 's-' + userId, ticketVerified: true, user: { userId, displayName: 'A', isGuest: false }, rooms: new Set(),
    on: (e, cb) => { h[e] = cb; }, emit: jest.fn(), join: jest.fn(), leave: jest.fn(), h,
  };
}
const io = { to: jest.fn(() => ({ emit: jest.fn() })), emit: jest.fn(), sockets: { adapter: { rooms: new Map() } } };
const errCodes = (s) => s.emit.mock.calls.filter(([e]) => /:error$/.test(e)).map(([, d]) => d.code);

const ODD = [undefined, null, [], ['x'], 'str', 5, {}, { tournamentId: 5 }, { pairingId: {} }];

describe('onValidated strict schema: bad_payload ack + missing-ack safe (helper contract)', () => {
  test('rejects with bad_payload when acked, silent without ack', () => {
    const s = mkSocket(); const handler = jest.fn();
    onValidated(s, 'ev', z.object({ a: z.string() }), handler);
    const ack = jest.fn();
    s.h.ev({ a: 1 }, ack);
    expect(ack).toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
    expect(() => s.h.ev({ a: 1 })).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
    s.h.ev({ a: 'ok' }, ack);
    expect(handler).toHaveBeenCalledWith({ a: 'ok' }, ack);
  });
});

describe('GameHandler non-move events', () => {
  const NO_PAYLOAD = ['game:resync', 'game:resign', 'game:draw_offer', 'game:draw_accept', 'game:draw_decline',
    'game:undo_request', 'game:undo_accept', 'game:undo_decline', 'game:request_time', 'game:time_accept', 'game:time_decline'];

  test('hot-path events stay unwrapped', () => {
    const s = mkSocket(); GameHandler.register(io, s);
    expect(typeof s.h['game:move2']).toBe('function');
    expect(s.h['game:move']).toBeUndefined(); // #634: legacy object form dropped
  });

  test.each(NO_PAYLOAD)('%s: any payload / extra args / ack never throws and never answers bad_payload', (ev) => {
    for (const p of ODD) {
      const s = mkSocket(); GameHandler.register(io, s);
      const ack = jest.fn();
      expect(() => s.h[ev](p)).not.toThrow();
      expect(() => s.h[ev](p, ack)).not.toThrow();
      expect(ack).not.toHaveBeenCalledWith(BAD_PAYLOAD_ACK);
    }
  });

  test('no active game: wire codes unchanged', () => {
    const s = mkSocket(); GameHandler.register(io, s);
    s.h['game:resign']();
    s.h['game:undo_request']({});
    s.h['game:request_time']([]);
    expect(errCodes(s)).toEqual(['NO_ACTIVE_GAME', 'NO_ACTIVE_GAME', 'NO_ACTIVE_GAME']);
  });

  test.each(['game:swap2_place', 'game:swap2_choice'])('%s: odd payload → NO_ACTIVE_SWAP2 (not bad_payload)', (ev) => {
    for (const p of ODD) {
      const s = mkSocket(); GameHandler.register(io, s);
      expect(() => s.h[ev](p)).not.toThrow();
      expect(errCodes(s)).toEqual(['NO_ACTIVE_SWAP2']);
    }
  });
});

describe('TournamentHandler', () => {
  const NEEDS_ID = ['tournament:register', 'tournament:unregister', 'tournament:register_team', 'tournament:unregister_team',
    'tournament:start', 'tournament:cancel', 'tournament:withdraw', 'tournament:get'];

  test.each(NEEDS_ID)('%s: missing/odd payload → MISSING_TOURNAMENT_ID, no ack needed', (ev) => {
    for (const p of [undefined, null, [], 'str', 5, {}]) {
      const s = mkSocket(); TournamentHandler.register(io, s);
      expect(() => s.h[ev](p)).not.toThrow();
      expect(errCodes(s)).toEqual(['MISSING_TOURNAMENT_ID']);
    }
  });

  test('tournament:get unknown id → TOURNAMENT_NOT_FOUND', () => {
    const s = mkSocket(); TournamentHandler.register(io, s);
    s.h['tournament:get']({ tournamentId: 'nope' }, jest.fn());
    expect(errCodes(s)).toEqual(['TOURNAMENT_NOT_FOUND']);
  });

  test('tournament:create passes fields through; odd payload does not throw', () => {
    const s = mkSocket(); TournamentHandler.register(io, s);
    s.h['tournament:create']({ name: 'T', format: 'x', ruleSet: 'y', clubSlug: 5 });
    expect(mockTM.createTournament).toHaveBeenLastCalledWith(expect.anything(), { name: 'T', format: 'x', ruleSet: 'y', clubSlug: undefined });
    for (const p of [undefined, [], 'str']) expect(() => s.h['tournament:create'](p)).not.toThrow();
  });

  test('subscribe/unsubscribe/leave_room accept anything', () => {
    for (const p of ODD) {
      const s = mkSocket(); TournamentHandler.register(io, s);
      expect(() => { s.h['tournament:unsubscribe'](p); s.h['tournament:leave_room'](p); }).not.toThrow();
    }
  });

  test('pairing actions: missing ids → MISSING_PAIRING_CONTEXT', () => {
    const s = mkSocket(); TournamentHandler.register(io, s);
    const evs = Object.keys(s.h).filter((e) => /^tournament:/.test(e) && !NEEDS_ID.includes(e)
      && !/subscribe|unsubscribe|create|leave_room/.test(e));
    expect(evs.length).toBeGreaterThan(0);
    for (const ev of evs) {
      s.emit.mockClear();
      expect(() => s.h[ev]()).not.toThrow();
      expect(errCodes(s)).toEqual(['MISSING_PAIRING_CONTEXT']);
    }
  });
});

describe('TournamentMatchHandler', () => {
  const CTX = ['tmatch:subscribe', 'tmatch:resign', 'tmatch:draw_offer', 'tmatch:draw_accept', 'tmatch:draw_decline'];

  test('hot-path events stay unwrapped', () => {
    const s = mkSocket(); TournamentMatchHandler.register(io, s);
    expect(s.h['tmatch:move']).toBeUndefined();
    expect(typeof s.h['tmatch:move2']).toBe('function');
  });

  test.each(CTX)('%s: odd payload → NO_ACTIVE_MATCH (not bad_payload)', (ev) => {
    for (const p of ODD) {
      const s = mkSocket(); TournamentMatchHandler.register(io, s);
      expect(() => s.h[ev](p)).not.toThrow();
      expect(errCodes(s)).toEqual(['NO_ACTIVE_MATCH']);
    }
  });

  test.each(['tmatch:swap2_place', 'tmatch:swap2_choice'])('%s: odd payload → NO_ACTIVE_SWAP2', (ev) => {
    for (const p of ODD) {
      const s = mkSocket(); TournamentMatchHandler.register(io, s);
      expect(() => s.h[ev](p)).not.toThrow();
      expect(errCodes(s)).toEqual(['NO_ACTIVE_SWAP2']);
    }
  });

  test('tmatch:take_control: ack gets NO_ACTIVE_MATCH; missing ack is safe', () => {
    for (const p of ODD) {
      const s = mkSocket(); TournamentMatchHandler.register(io, s);
      const ack = jest.fn();
      s.h['tmatch:take_control'](p, ack);
      expect(ack).toHaveBeenCalledWith({ ok: false, code: 'NO_ACTIVE_MATCH' });
      expect(() => s.h['tmatch:take_control'](p)).not.toThrow();
    }
  });

  test('tmatch:unsubscribe / chat / live_matches: odd payloads handled as before', () => {
    for (const p of ODD) {
      const s = mkSocket(); TournamentMatchHandler.register(io, s);
      expect(() => s.h['tmatch:unsubscribe'](p)).not.toThrow();
      expect(() => s.h['live_matches:unsubscribe'](p)).not.toThrow();
      s.h['tmatch:chat_message'](p);
      expect(errCodes(s)).toEqual(['MUST_BE_IN_MATCH_TO_CHAT']);
    }
  });
});
