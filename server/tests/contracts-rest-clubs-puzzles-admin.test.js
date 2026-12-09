'use strict';

/**
 * contracts-rest-clubs-puzzles-admin.test.js — F585: Zod contracts for REST clubs / puzzles / admin.
 * Core property: nothing accepted before F585 is rejected now; values equal the old inline arithmetic.
 */

const clubs = require('../contracts/clubs');
const puzzles = require('../contracts/puzzles');
const admin = require('../contracts/admin');

const ok = (schema, v) => {
  const r = schema.safeParse(v);
  expect(r.success).toBe(true);
  return r.data;
};

describe('clubs contracts', () => {
  test('list query: page/limit clamp like parseInt||default, never 400', () => {
    expect(ok(clubs.clubListQuerySchema, {})).toMatchObject({ page: 1, limit: 20, q: '' });
    expect(ok(clubs.clubListQuerySchema, { page: 'abc', limit: '2abc' })).toMatchObject({ page: 1, limit: 2 });
    expect(ok(clubs.clubListQuerySchema, { page: '-5', limit: '999' })).toMatchObject({ page: 1, limit: 50 });
    expect(ok(clubs.clubListQuerySchema, { page: ['3', '4'] }).page).toBe(3);
  });
  test('list query: q trimmed + sliced to 30, non-string → ""', () => {
    expect(ok(clubs.clubListQuerySchema, { q: `  ${'x'.repeat(40)} ` }).q).toBe('x'.repeat(30));
    expect(ok(clubs.clubListQuerySchema, { q: ['a'] }).q).toBe('');
  });
  test('object body: non-object → {}, keys kept', () => {
    expect(ok(clubs.clubObjectBodySchema, undefined)).toEqual({});
    expect(ok(clubs.clubObjectBodySchema, [1])).toEqual({});
    expect(ok(clubs.clubObjectBodySchema, { name: 'a', extra: 1 })).toEqual({ name: 'a', extra: 1 });
  });
  test('text/role/reason pass through untouched; missing → undefined', () => {
    expect(ok(clubs.clubTextBodySchema, { text: 5 }).text).toBe(5);
    expect(ok(clubs.clubTextBodySchema, null).text).toBeUndefined();
    expect(ok(clubs.clubRoleBodySchema, { role: 'officer' }).role).toBe('officer');
    expect(ok(clubs.clubReportBodySchema, { reason: 'x' }).reason).toBe('x');
  });
  test('vote option: missing → NaN, null/0 kept', () => {
    expect(ok(clubs.clubVoteBodySchema, {}).option).toBeNaN();
    expect(ok(clubs.clubVoteBodySchema, { option: null }).option).toBeNull();
    expect(ok(clubs.clubVoteBodySchema, { option: 0 }).option).toBe(0);
  });
});

describe('puzzles contracts', () => {
  test('title / moves pass through; object body keeps keys', () => {
    expect(ok(puzzles.puzzleTitleBodySchema, { title: 'T' }).title).toBe('T');
    expect(ok(puzzles.puzzleTitleBodySchema, undefined).title).toBeUndefined();
    expect(ok(puzzles.puzzleSolveBodySchema, { moves: [{ x: 1, y: 2 }, 'H8'] }).moves).toEqual([{ x: 1, y: 2 }, 'H8']);
    expect(ok(puzzles.puzzleObjectBodySchema, { decision: 'approve' })).toEqual({ decision: 'approve' });
  });
});

describe('admin contracts', () => {
  test('lock: only literal true locks', () => {
    expect(ok(admin.adminLockBodySchema, { locked: true, reason: 'r' })).toEqual({ locked: true, reason: 'r' });
    for (const locked of ['true', 1, false, undefined]) expect(ok(admin.adminLockBodySchema, { locked }).locked).toBe(false);
    expect(ok(admin.adminLockBodySchema, null).locked).toBe(false);
  });
  test('role passes through; object body non-object → {}', () => {
    expect(ok(admin.adminRoleBodySchema, { role: 'moderator' }).role).toBe('moderator');
    expect(ok(admin.adminObjectBodySchema, 'x')).toEqual({});
  });
});
