'use strict';

/**
 * contracts-rest-core.test.js — F583: Zod contracts for REST auth / profile / games / presence.
 * Core property: no body/query accepted before F583 is rejected now, and per-field 400 codes are unchanged.
 */

const express = require('express');
const http = require('http');
const { validateBody, validateQuery, fieldErrors } = require('../contracts/http');
const auth = require('../contracts/auth');
const profile = require('../contracts/profile');
const games = require('../contracts/games');

function startApp(setup) {
  const app = express();
  app.use(express.json());
  setup(app);
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve({ server, port: server.address().port }));
  });
}

function call(port, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ port, method, path, headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {} }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, json: raw ? JSON.parse(raw) : null }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

describe('auth contracts', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await startApp((app) => {
      const echo = (req, res) => res.json({ body: req.body });
      app.post('/register', validateBody(auth.registerBodySchema, { onInvalid: fieldErrors(auth.REGISTER_ERRORS) }), echo);
      app.post('/login', validateBody(auth.loginBodySchema, { onInvalid: fieldErrors(auth.LOGIN_ERRORS) }), echo);
      app.post('/upgrade', validateBody(auth.upgradeSessionBodySchema, { onInvalid: fieldErrors(auth.UPGRADE_SESSION_ERRORS) }), echo);
    });
  });
  afterAll(() => ctx.server.close());

  const ok = { username: 'alice_1', displayName: 'Alice', password: 'secret1' };
  test.each([
    ['valid', ok, 200, undefined],
    ['username too short', { ...ok, username: 'ab' }, 400, 'USERNAME_INVALID'],
    ['username non-string', { ...ok, username: { a: 1 } }, 400, 'USERNAME_INVALID'],
    ['username missing', { displayName: 'Alice', password: 'secret1' }, 400, 'USERNAME_INVALID'],
    ['displayName forbidden char', { ...ok, displayName: 'A<b>' }, 400, 'DISPLAY_NAME_INVALID'],
    ['displayName 1 char after trim', { ...ok, displayName: ' A ' }, 400, 'DISPLAY_NAME_INVALID'],
    ['password 5 chars', { ...ok, password: '12345' }, 400, 'PASSWORD_TOO_SHORT'],
    ['password number', { ...ok, password: 123456 }, 400, 'PASSWORD_TOO_SHORT'],
    ['order: username before password', { username: 'x', displayName: 'Alice', password: '1' }, 400, 'USERNAME_INVALID'],
    ['order: displayName before password', { ...ok, displayName: '', password: '1' }, 400, 'DISPLAY_NAME_INVALID'],
    ['array body reads as empty', [], 400, 'USERNAME_INVALID'],
  ])('register: %s', async (_n, body, status, code) => {
    const r = await call(ctx.port, 'POST', '/register', body);
    expect(r.status).toBe(status);
    if (code) expect(r.json.code).toBe(code);
    else expect(r.json.body).toEqual(ok);
  });

  test('register: valid body keeps displayName untrimmed for the route to trim; extra keys dropped', async () => {
    const r = await call(ctx.port, 'POST', '/register', { ...ok, displayName: '  Bob  ', admin: true });
    expect(r.json.body).toEqual({ ...ok, displayName: '  Bob  ' });
  });

  test.each([
    ['valid', { username: 'a', password: 'b' }, 200],
    ['empty username', { username: '', password: 'b' }, 400],
    ['object password', { username: 'a', password: { $ne: 1 } }, 400],
    ['array username', { username: ['a'], password: 'b' }, 400],
    ['number username', { username: 5, password: 'b' }, 400],
    ['missing', {}, 400],
  ])('login: %s', async (_n, body, status) => {
    const r = await call(ctx.port, 'POST', '/login', body);
    expect(r.status).toBe(status);
    if (status === 400) expect(r.json.code).toBe('MISSING_CREDENTIALS'); // never a user-enumerating code
  });

  test.each([
    [{ token: 'abc' }, 200],
    [{ token: '' }, 400],
    [{ token: 5 }, 400],
    [{}, 400],
  ])('upgrade-session %j → %i', async (body, status) => {
    const r = await call(ctx.port, 'POST', '/upgrade', body);
    expect(r.status).toBe(status);
    if (status === 400) expect(r.json.code).toBe('MISSING_TOKEN');
  });
});

describe('profile contracts', () => {
  const parseBody = (b) => profile.profileUpdateBodySchema.safeParse(b);
  const firstKey = (b) => { const r = parseBody(b); return r.success ? null : r.error.issues[0].path[0]; };

  test('PUT body: valid fields pass, absent fields stay absent', () => {
    expect(parseBody({}).data).toEqual({});
    expect(parseBody([]).data).toEqual({});
    expect(parseBody({ bio: 'hi', uiSkin: 'zen', hideHistory: true, country: 'VN', city: ' Hà Nội ', whoCanDm: 'friends', hideOnline: false }).success).toBe(true);
    expect(parseBody({ country: '' }).success).toBe(true);
  });

  test.each([
    [{ bio: 'x'.repeat(281) }, 'bio'],
    [{ bio: null }, 'bio'],
    [{ bio: 5 }, 'bio'],
    [{ uiSkin: 'neon' }, 'uiSkin'],
    [{ hideHistory: 'true' }, 'hideHistory'],
    [{ hideBio: 1 }, 'hideBio'],
    [{ country: 'vn' }, 'country'],
    [{ country: 'VNM' }, 'country'],
    [{ city: 'a<b' }, 'city'],
    [{ city: 'x'.repeat(41) }, 'city'],
    [{ whoCanDm: 'all' }, 'whoCanDm'],
    [{ whoCanChallenge: null }, 'whoCanChallenge'],
    [{ whoCanFriend: 1 }, 'whoCanFriend'],
    [{ hideOnline: 'no' }, 'hideOnline'],
  ])('PUT body %j fails on %s with its own code', (body, key) => {
    expect(firstKey(body)).toBe(key);
    const out = fieldErrors(profile.PROFILE_UPDATE_ERRORS)(parseBody(body).error);
    expect(out.code).toBe(profile.PROFILE_UPDATE_ERRORS[key].code);
  });

  test('PUT body: boundaries (bio 280, city 40 trimmed) pass', () => {
    expect(parseBody({ bio: 'x'.repeat(280) }).success).toBe(true);
    expect(parseBody({ city: `  ${'x'.repeat(40)}  ` }).success).toBe(true);
  });

  test('PUT body: first failing field in legacy check order wins', () => {
    expect(firstKey({ hideOnline: 'x', country: 'zz', bio: 5 })).toBe('bio');
    expect(firstKey({ hideOnline: 'x', whoCanDm: 'x' })).toBe('whoCanDm');
    expect(firstKey({ hideOnline: 'x', city: '<' })).toBe('city');
  });

  test('history query never rejects and reproduces the legacy coercion', () => {
    const q = (o) => profile.profileHistoryQuerySchema.parse(o);
    expect(q({})).toEqual({ page: 1, tz: 0, vs: undefined, guest: undefined, day: null });
    expect(q({ page: 'abc', tz: 'x' })).toMatchObject({ page: 1, tz: 0 });
    expect(q({ page: '2abc' }).page).toBe(2);
    expect(q({ page: ['3', '4'] }).page).toBe(3);
    expect(q({ page: '-5' }).page).toBe(1);
    expect(q({ tz: '99999' }).tz).toBe(840);
    expect(q({ tz: '-99999' }).tz).toBe(-720);
    expect(q({ vs: 'x'.repeat(50), guest: 'g'.repeat(90) })).toMatchObject({ vs: 'x'.repeat(40), guest: 'g'.repeat(80) });
    expect(q({ vs: ['a'] }).vs).toBeUndefined();
    expect(q({ vs: '' }).vs).toBe('');
    expect(q({ day: '' }).day).toBeNull();
    expect(q({ day: 'garbage' }).day).toBe('garbage'); // route answers DAY_INVALID after its 404/403 gates
    expect(profile.DAY_RE.test('2026-11-02')).toBe(true);
  });

  test('rating-history query: category fallback, days clamp [7, 365] default 90', () => {
    const q = (o) => profile.ratingHistoryQuerySchema.parse(o);
    expect(q({})).toEqual({ category: 'freestyle', days: 90 });
    expect(q({ category: 'caro', days: '1' })).toEqual({ category: 'caro', days: 7 });
    expect(q({ category: ['caro'], days: '99999' })).toEqual({ category: 'freestyle', days: 365 });
    expect(q({ days: 'abc' }).days).toBe(90);
  });
});

describe('games / presence contracts', () => {
  test('games query: page/limit use legacy parseInt (no radix), never reject', () => {
    const q = (o) => games.gamesQuerySchema.parse(o);
    expect(q({})).toEqual({ page: 1, limit: 20, filters: {} });
    expect(q({ page: '0x10', limit: '0x10' })).toMatchObject({ page: 16, limit: 16 });
    expect(q({ page: 'abc', limit: '999' })).toMatchObject({ page: 1, limit: 50 });
    expect(q({ limit: '0' }).limit).toBe(20); // 0 is falsy → default, as before
    expect(q({ limit: '-3' }).limit).toBe(1);
    expect(q({ page: ['2'] }).page).toBe(2);
  });

  test('games query: filters keep only valid parts', () => {
    const q = (o) => games.gamesQuerySchema.parse(o).filters;
    expect(q({ player: '  bob  ', from: '2026-01-02', to: '2026-01-03', result: 'win' })).toEqual({
      player: 'bob', from: '2026-01-02T00:00:00.000Z', to: '2026-01-03T23:59:59.999Z', result: 'win',
    });
    expect(q({ player: '   ', from: '2026-1-2', to: 'x', result: 'loss' })).toEqual({});
    expect(q({ player: ['a'], result: ['win'] })).toEqual({});
    expect(q({ player: 'x'.repeat(80) }).player).toHaveLength(50);
    expect(q({ result: 'draw' })).toEqual({ result: 'draw' });
  });

  test('page/limit query for tournament games', () => {
    expect(games.pageLimitQuerySchema.parse({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10 });
    expect(games.pageLimitQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  test('presence body: only exact "away" is away; tab id must match the token shape', () => {
    const p = (b) => games.presenceBodySchema.parse(b);
    expect(p({})).toEqual({ tab: '', presence: 'active' });
    expect(p(undefined)).toEqual({ tab: '', presence: 'active' });
    expect(p({ presence: 'away', tab: 'tab-1_A' })).toEqual({ tab: 'tab-1_A', presence: 'away' });
    expect(p({ presence: 'AWAY', tab: 'bad tab!' })).toEqual({ tab: '', presence: 'active' });
    expect(p({ tab: 'x'.repeat(33) }).tab).toBe('');
    expect(p({ tab: 5, presence: ['away'] })).toEqual({ tab: '', presence: 'active' });
  });

  test('report body passes side/reason untouched (validated by CheatReportService)', () => {
    expect(games.gameReportBodySchema.parse({ side: 'BLACK', reason: 'r', extra: 1 })).toEqual({ side: 'BLACK', reason: 'r' });
    expect(games.gameReportBodySchema.parse(null)).toEqual({});
  });

  test('validateQuery stores parsed output, never 400 for junk', async () => {
    const ctx = await startApp((app) => {
      app.get('/g', validateQuery(games.gamesQuerySchema), (req, res) => res.json(req.validatedQuery));
    });
    const r = await call(ctx.port, 'GET', '/g?page=abc&limit=2abc&result=zzz&page=5');
    ctx.server.close();
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ page: 1, limit: 2, filters: {} }); // duplicate page → array → legacy parseInt("abc,5") NaN → 1
  });
});
