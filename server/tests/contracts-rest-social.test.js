'use strict';

/**
 * contracts-rest-social.test.js — F584: Zod contracts for REST friends / dm / challenges / room-invites / notifications.
 * Core property: nothing accepted before F584 is rejected now; coerced values equal the old inline arithmetic.
 */

const social = require('../contracts/social');
const dm = require('../contracts/dm');
const challenges = require('../contracts/challenges');

const ok = (schema, v) => {
  const r = schema.safeParse(v);
  expect(r.success).toBe(true);
  return r.data;
};

describe('dm contracts', () => {
  test('before: integer kept, omitted/blank/garbage → undefined (never 0)', () => {
    expect(ok(dm.dmHistoryQuerySchema, {}).before).toBeUndefined();
    expect(ok(dm.dmHistoryQuerySchema, { before: '' }).before).toBeUndefined();
    expect(ok(dm.dmHistoryQuerySchema, { before: 'abc' }).before).toBeUndefined();
    expect(ok(dm.dmHistoryQuerySchema, { before: '42' }).before).toBe(42);
    expect(ok(dm.dmHistoryQuerySchema, { before: '42abc' }).before).toBe(42);
    expect(ok(dm.dmHistoryQuerySchema, { before: ['7', '8'] }).before).toBe(7);
  });
  test('text: string kept, anything else → ""; non-object body → {}', () => {
    expect(ok(dm.dmSendBodySchema, { text: 'hi' }).text).toBe('hi');
    expect(ok(dm.dmSendBodySchema, { text: 5 }).text).toBe('');
    expect(ok(dm.dmSendBodySchema, undefined).text).toBe('');
    expect(ok(dm.dmSendBodySchema, [1]).text).toBe('');
  });
});

describe('social contracts', () => {
  test('friend search q passes through untouched (service trims/slices)', () => {
    expect(ok(social.friendSearchQuerySchema, { q: ' bob ' }).q).toBe(' bob ');
    expect(ok(social.friendSearchQuerySchema, {}).q).toBeUndefined();
    expect(ok(social.friendSearchQuerySchema, { q: ['a', 'b'] }).q).toEqual(['a', 'b']);
  });
  test('notification read id: integer else null', () => {
    expect(ok(social.notificationReadBodySchema, { id: 5 }).id).toBe(5);
    expect(ok(social.notificationReadBodySchema, { id: '5' }).id).toBeNull();
    expect(ok(social.notificationReadBodySchema, { id: 1.5 }).id).toBeNull();
    expect(ok(social.notificationReadBodySchema, {}).id).toBeNull();
    expect(ok(social.notificationReadBodySchema, null).id).toBeNull();
  });
  test('room invite body: to/roomId pass through, bad body → {}', () => {
    expect(ok(social.roomInviteSendBodySchema, { to: 'bob', roomId: 'r1', x: 1 })).toEqual({ to: 'bob', roomId: 'r1' });
    expect(ok(social.roomInviteSendBodySchema, 'junk')).toEqual({});
    expect(ok(social.roomInviteSendBodySchema, { to: 3 }).to).toBe(3);
  });
});

describe('challenge contract', () => {
  test('keeps every key (legacy + settings shapes) and never rejects', () => {
    const body = { to: 'bob', settings: { boardSize: 15 }, games: 3, stake: 'none', rule: 'free', time: '5+0', rated: true };
    expect(ok(challenges.challengeSendBodySchema, body)).toEqual(body);
    expect(ok(challenges.challengeSendBodySchema, undefined)).toEqual({});
    expect(ok(challenges.challengeSendBodySchema, [1])).toEqual({});
    expect(ok(challenges.challengeSendBodySchema, 'x')).toEqual({});
  });
});
