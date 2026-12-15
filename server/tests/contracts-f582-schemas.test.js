'use strict';

/**
 * F582 contract modules: chat, engine, game, tournament (+ tmatch).
 * These contracts are lenient on purpose (F579 Don't: never reject a payload accepted today): the
 * assertions cover valid shapes, every odd shape the legacy handlers tolerated, and onValidated's
 * missing-ack behaviour.
 */

const { onValidated } = require('../contracts/socket');
const chat = require('../contracts/chat');
const engine = require('../contracts/engine');
const game = require('../contracts/game');
const tournament = require('../contracts/tournament');

const ODD = [undefined, null, 0, 42, 'str', true, [], [1, 2], {}, { unrelated: 1 }];

const OBJECT_SCHEMAS = {
  chatMessageSchema: [chat.chatMessageSchema, { cid: 'c1', text: 'hi' }, ['cid', 'text']],
  roomReactSchema: [chat.roomReactSchema, { kind: 'heart' }, ['kind']],
  privateMessageSendSchema: [chat.privateMessageSendSchema, { toUserId: 'u2', text: 'yo' }, ['toUserId', 'text']],
  engineRequestSchema: [engine.engineRequestSchema, { purpose: 'hint', gameId: 'g', variant: 'multi', takeover: true }, ['purpose', 'gameId', 'variant', 'takeover', 'mode', 'preset', 'source']],
  engineReadySchema: [engine.engineReadySchema, { leaseId: 'L', info: { cores: 4 } }, ['leaseId', 'info']],
  engineEventSchema: [engine.engineEventSchema, { leaseId: 'L', jobId: 1, events: [{ type: 'info' }] }, ['leaseId', 'jobId', 'events']],
  engineDoneSchema: [engine.engineDoneSchema, { leaseId: 'L', jobId: 1, coord: { x: 7, y: 7 } }, ['leaseId', 'jobId', 'coord', 'finalStats']],
  engineErrorSchema: [engine.engineErrorSchema, { leaseId: 'L', jobId: 1, code: 'X' }, ['leaseId', 'jobId', 'code']],
  gameSwap2PlaceSchema: [game.gameSwap2PlaceSchema, { x: 1, y: '2' }, ['x', 'y']],
  gameSwap2ChoiceSchema: [game.gameSwap2ChoiceSchema, { choice: 'swap', n: 2 }, ['choice', 'n']],
  tournamentCreateSchema: [tournament.tournamentCreateSchema, { name: 'N', format: 'swiss', ruleSet: {}, clubSlug: 'c' }, ['name', 'format', 'ruleSet', 'clubSlug']],
  tournamentIdSchema: [tournament.tournamentIdSchema, { tournamentId: 't1' }, ['tournamentId']],
  tournamentRegisterTeamSchema: [tournament.tournamentRegisterTeamSchema, { tournamentId: 't1', clubSlug: 'c', usernames: ['a'] }, ['tournamentId', 'clubSlug', 'usernames']],
  tournamentUnregisterTeamSchema: [tournament.tournamentUnregisterTeamSchema, { tournamentId: 't1', clubSlug: 'c' }, ['tournamentId', 'clubSlug']],
  tournamentCancelSchema: [tournament.tournamentCancelSchema, { tournamentId: 't1', reason: 'r' }, ['tournamentId', 'reason']],
  tournamentWithdrawSchema: [tournament.tournamentWithdrawSchema, { tournamentId: 't1', entryId: 'e' }, ['tournamentId', 'entryId']],
  tournamentPairingSchema: [tournament.tournamentPairingSchema, { tournamentId: 't1', pairingId: 'p1', proposedTime: 5, reason: 'r' }, ['tournamentId', 'pairingId', 'proposedTime', 'finalTime', 'reason', 'newProposedTime']],
  tmatchContextSchema: [tournament.tmatchContextSchema, { tournamentId: 't1', pairingId: 'p1' }, ['tournamentId', 'pairingId']],
  tmatchUnsubscribeSchema: [tournament.tmatchUnsubscribeSchema, { pairingId: 'p1' }, ['pairingId']],
  tmatchChatSchema: [tournament.tmatchChatSchema, { pairingId: 'p1', text: 'gg' }, ['pairingId', 'text']],
  tmatchSwap2PlaceSchema: [tournament.tmatchSwap2PlaceSchema, { tournamentId: 't', pairingId: 'p', x: 1, y: 2 }, ['tournamentId', 'pairingId', 'x', 'y']],
  tmatchSwap2ChoiceSchema: [tournament.tmatchSwap2ChoiceSchema, { tournamentId: 't', pairingId: 'p', choice: 'a', n: 1 }, ['tournamentId', 'pairingId', 'choice', 'n']],
};

describe('F582 object contracts', () => {
  for (const [name, [schema, valid, keys]] of Object.entries(OBJECT_SCHEMAS)) {
    test(`${name}: valid payload passes through verbatim`, () => {
      const r = schema.safeParse(valid);
      expect(r.success).toBe(true);
      for (const k of Object.keys(valid)) expect(r.data[k]).toBe(valid[k]);
    });

    test(`${name}: unknown keys are dropped, exposed keys are exactly the contract`, () => {
      const r = schema.safeParse({ ...valid, __evil: 1 });
      expect(r.success).toBe(true);
      expect(Object.keys(r.data).sort()).toEqual([...keys].sort());
    });

    test.each(ODD.map((v) => [JSON.stringify(v), v]))(`${name}: odd payload %s is never rejected`, (_l, v) => {
      const r = schema.safeParse(v);
      expect(r.success).toBe(true);
      if (v === null || typeof v !== 'object') for (const k of keys) expect(r.data[k]).toBeUndefined();
    });
  }

  test('missing keys stay undefined (Zod 4 nonoptional trap)', () => {
    expect(chat.chatMessageSchema.safeParse({}).data).toEqual({ cid: undefined, text: undefined });
  });
});

describe('F582 no-payload contracts', () => {
  const schemas = { game: game.gameNoPayloadSchema, tournament: tournament.tournamentNoPayloadSchema, tmatch: tournament.tmatchNoPayloadSchema };
  for (const [name, schema] of Object.entries(schemas)) {
    test.each(ODD.map((v) => [JSON.stringify(v), v]))(`${name}: %s accepted`, (_l, v) => {
      const r = schema.safeParse(v);
      expect(r.success).toBe(true);
      expect(r.data).toBeUndefined();
    });
  }
});

describe('onValidated with an F582 schema', () => {
  function fakeSocket() {
    const h = {};
    return { h, on: (e, fn) => { h[e] = fn; } };
  }

  test('ack-only call (no payload) reaches the handler with all-undefined fields and gets the handler ack', () => {
    const s = fakeSocket();
    const seen = jest.fn();
    onValidated(s, 'chat:message', chat.chatMessageSchema, (p, ack) => { seen(p); ack({ ok: true }); });
    const ack = jest.fn();
    s.h['chat:message'](ack);
    expect(seen).toHaveBeenCalledWith({ cid: undefined, text: undefined });
    expect(ack).toHaveBeenCalledWith({ ok: true });
  });

  test('missing ack never throws', () => {
    const s = fakeSocket();
    const seen = jest.fn();
    onValidated(s, 'tmatch:take_control', tournament.tmatchContextSchema, (p, ack) => { seen(p, ack); });
    expect(() => s.h['tmatch:take_control']({ pairingId: 'p' })).not.toThrow();
    expect(seen).toHaveBeenCalledWith({ tournamentId: undefined, pairingId: 'p' }, undefined);
  });

  test('a schema that does reject (strict) still answers bad_payload / drops silently — pattern unchanged', () => {
    const { z } = require('zod');
    const s = fakeSocket();
    const handler = jest.fn();
    onValidated(s, 'x', z.strictObject({ a: z.string() }), handler);
    const ack = jest.fn();
    s.h.x({ a: 1 }, ack);
    expect(ack).toHaveBeenCalledWith({ ok: false, error: 'bad_payload' });
    expect(() => s.h.x({ a: 1 })).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });
});
