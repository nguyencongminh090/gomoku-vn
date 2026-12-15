'use strict';
/** F580: the v2 server side — the /v2 router (built files, direct-route), the static shell at `/`, and who may use the engine. */
const { EventEmitter } = require('events');
const express = require('express');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { createV2Router, createV2RootPages } = require('../v2/serve');

describe('createV2Router', () => {
  let dir; let server; let base;
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-dist-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>v2</title>');
    fs.writeFileSync(path.join(dir, 'assets', 'a-1.js'), 'x');
    const app = express();
    app.use('/v2', createV2Router({ distDir: dir }));
    app.use((req, res) => res.status(418).send('v1'));
    server = http.createServer(app).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const get = (p) => fetch(base + p, { redirect: 'manual' });

  test('/v2 assets are isolated; a page URL there redirects to the root', async () => {
    const r = await get('/v2/assets/a-1.js');
    expect(r.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(r.headers.get('cross-origin-embedder-policy')).toBe(require('../config/csp').ENGINE_COEP);
    expect(r.headers.get('x-robots-tag')).toBeNull();
    const p = await get('/v2/rankings?x=1');
    expect([p.status, p.headers.get('location')]).toEqual([302, '/rankings?x=1']);
    expect((await get('/v2/assets/a-1.js')).headers.get('cache-control')).toMatch(/immutable/);
    expect(await (await get('/v2/assets/gone.js')).text()).toBe('Not found');
  });
  test.each(['/api/x', '/socket.io/', '/og/x', '/oauth-complete.html', '/offline.html', '/diagnostic.html', '/v2x'])('%s is not its business', async (p) => {
    expect((await get(p)).status).toBe(418);
  });

  test('/v2/direct-route returns 204 no-store and issues or clears gvn_sock for #415 SPA auth', async () => {
    const config = require('../config');
    const directRoute = require('../socket/direct-route');
    const directCfg = { enabled: true, url: 'https://direct.play3cr.win', port: 3999, countries: new Set(['VN']) };
    const sessionManager = { getValidSession: (sid) => (sid === 'sid-B' ? { sessionId: 'sid-B' } : null) };
    const app2 = express();
    app2.use('/v2', createV2Router({ distDir: dir, directCfg, sessionManager }));
    const srv2 = http.createServer(app2).listen(0);
    await new Promise((r) => srv2.once('listening', r));
    const base2 = `http://127.0.0.1:${srv2.address().port}`;
    try {
      // Eligible country + valid session → fresh nonce for sid-B.
      const r1 = await fetch(`${base2}/v2/direct-route`, {
        headers: { cookie: `${config.SESSION_COOKIE_NAME}=sid-B`, 'cf-ipcountry': 'VN' },
      });
      expect(r1.status).toBe(204);
      expect(r1.headers.get('cache-control')).toBe('no-store');
      const set1 = r1.headers.get('set-cookie') || '';
      const m = set1.match(/gvn_sock=([^;]+)/);
      expect(m).not.toBeNull();
      const parsed = JSON.parse(decodeURIComponent(m[1]));
      expect(parsed.u).toBe('https://direct.play3cr.win');
      expect(directRoute.open(parsed.n, directRoute.KIND_NONCE)).toMatchObject({ sessionId: 'sid-B', country: 'VN' });

      // Invalid/signed-out session with stale gvn_sock → clears gvn_sock.
      const r2 = await fetch(`${base2}/v2/direct-route`, {
        headers: { cookie: `${config.SESSION_COOKIE_NAME}=dead; gvn_sock=stale`, 'cf-ipcountry': 'VN' },
      });
      expect(r2.status).toBe(204);
      expect(r2.headers.get('set-cookie')).toMatch(/gvn_sock=;/);

      // Default router without directCfg → quiet 204 no-store, no cookie.
      const r3 = await get('/v2/direct-route');
      expect(r3.status).toBe(204);
      expect(r3.headers.get('cache-control')).toBe('no-store');
      expect(r3.headers.get('set-cookie')).toBeNull();
    } finally {
      srv2.close();
    }
  });
});

describe('#589 static shell', () => {
  let dir; let server; let base;
  const INDEX = '<!DOCTYPE html>\n<html lang="vi">\n<head>\n  <script type="module" src="/v2/assets/index-1.js"></script>\n</head>\n<body class="pl">\n  <div id="app"></div>\n</body>\n</html>';
  const manifest = (h1) => ({
    routes: {
      rankings: { js: ['assets/rankings-1.js'], css: ['assets/rankings-1.css'] },
      room: { js: ['assets/room-1.js'], css: [] },
      admin: { js: ['assets/admin-1.js'], css: ['assets/admin-1.css'] },
    },
    i18n: { vi: 'assets/vi-1.js', en: 'assets/en-1.js' },
    text: {
      vi: { 'shell.lobby': 'Trang chủ', 'lobby.rankings': 'Xếp hạng', 'shell.learn': 'Học', 'v2.lab': 'Đo máy', 'rankings.h1': h1, 'login.btn_login': 'Đăng nhập' },
      en: { 'shell.lobby': 'Home', 'lobby.rankings': 'Rankings', 'shell.learn': 'Learn', 'v2.lab': 'Device check', 'rankings.h1': 'Rankings', 'login.btn_login': 'Login' },
    },
  });
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-shell-'));
    fs.writeFileSync(path.join(dir, 'index.html'), INDEX);
    fs.writeFileSync(path.join(dir, 'shell.json'), JSON.stringify(manifest('Bảng <xếp> hạng')));
    const app = express();
    app.use(require('../seo/lang').enPrefix());
    const root = createV2RootPages({ distDir: dir });
    app.use(root.router);
    app.use((req, res) => { if (!root.missing(req, res)) res.status(500).end(); });
    server = http.createServer(app).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const page = async (p, headers = {}) => { const r = await fetch(base + p, { headers }); return { r, html: await r.text() }; };

  test('rankings: heading + nav in #app, route CSS and chunk + dictionary preloaded, escaped, isolated', async () => {
    const { r, html } = await page('/rankings?category=renju');
    expect(r.status).toBe(200);
    expect(r.headers.get('cross-origin-embedder-policy')).toBe(require('../config/csp').ENGINE_COEP);
    expect(r.headers.get('vary')).toMatch(/Cookie/);
    expect(html).toMatch('<html lang="vi"');
    expect(html).toMatch('<link rel="stylesheet" crossorigin href="/v2/assets/rankings-1.css">');
    expect(html).toMatch('<link rel="modulepreload" crossorigin href="/v2/assets/rankings-1.js">');
    expect(html).toMatch('<link rel="modulepreload" crossorigin href="/v2/assets/vi-1.js">');
    expect(html).not.toMatch('en-1.js');
    expect(html).toMatch('<h1 id="rk-h1">Bảng &#60;xếp&#62; hạng</h1>');
    expect(html).toMatch('<a class="is-active" aria-current="page" href="/rankings">Xếp hạng</a>');
    expect(html).not.toMatch(/<script>/); // CSP: no inline script
  });
  test.each([
    ['/en/rankings', {}, 'en'], ['/rankings', { cookie: 'a=1; play3cr_lang=en' }, 'en'], ['/rankings', { cookie: 'play3cr_lang=xx' }, 'vi'],
  ])('%s %j → %s', async (p, headers, l) => {
    const { html } = await page(p, headers);
    expect(html).toMatch(`<html lang="${l}"`);
    expect(html).toMatch(`/v2/assets/${l}-1.js`);
    if (l === 'en') expect(html).toMatch('<a class="is-active" aria-current="page" href="/en/rankings">Rankings</a>');
  });
  test('room: no site nav (v1 own bar); unknown route: 404 with the nav', async () => {
    const room = await page('/room?id=X');
    expect(room.html).toMatch('/v2/assets/room-1.js');
    expect(room.html).toMatch('class="page-split"'); // signed out: the login shell
    expect(room.html).not.toMatch('class="pnav');
    const signed = await page('/room?id=X', { cookie: `${require('../config').SESSION_COOKIE_NAME}=abc` });
    expect(signed.html).not.toMatch('<h1');
    expect(signed.html).not.toMatch('class="pnav');
    const missing = await page('/nope');
    expect(missing.r.status).toBe(404);
    expect(missing.html).toMatch('class="pnav"');
  });
  test('F598 admin: static shell never preloads admin JS/CSS chunks', async () => {
    const adm = await page('/admin');
    expect(adm.r.status).toBe(200);
    expect(adm.html).not.toMatch('admin-1.js');
    expect(adm.html).not.toMatch('admin-1.css');
    expect(adm.html).toMatch('/v2/assets/vi-1.js');
  });
  test('a new build is picked up; a build without shell.json is served as is', async () => {
    fs.writeFileSync(path.join(dir, 'shell.json'), JSON.stringify(manifest('Mới')));
    fs.writeFileSync(path.join(dir, 'index.html'), INDEX.replace('index-1', 'index-2'));
    fs.utimesSync(path.join(dir, 'index.html'), new Date(), new Date(Date.now() + 5000));
    expect((await page('/rankings')).html).toMatch('<h1 id="rk-h1">Mới</h1>');
    fs.rmSync(path.join(dir, 'shell.json'));
    fs.utimesSync(path.join(dir, 'index.html'), new Date(), new Date(Date.now() + 10000));
    expect((await page('/rankings')).html).toBe(INDEX.replace('index-1', 'index-2'));
  });
});

describe('engine access', () => {
  const { ENGINE_OWNER_IDS } = require('../config');
  const accuracy = require('../managers/AccuracyService');
  const access = require('../v2/engine-access');
  const EngineHandler = require('../socket/handlers/EngineHandler');
  const roomManager = require('../managers/RoomManager');
  const database = require('../db/database');
  const { tournamentGameMap } = require('../socket/tournamentState');
  const user = { userId: 'u1' };
  const ask = (gameId, purpose = 'analysis') => access.authorize({ user, purpose, gameId, socket: socket() });
  const game = (status, id = 'u1') => ({ status, players: [{ userId: id }, { userId: 'u2' }] });
  const row = { ended_at: '2026-01-01', board_size: 15, winning_rule: 'freestyle', walls: '[]', portals: null, moves: JSON.stringify([{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }]) };
  let room; let lease; let submit; let transport; let revoked;

  beforeEach(() => {
    ENGINE_OWNER_IDS.add(user.userId);
    jest.spyOn(accuracy, 'save').mockImplementation(() => {});
    jest.spyOn(require('../managers/SessionManager'), 'getValidSession').mockReturnValue(user);
    jest.spyOn(database, 'getUserById').mockReturnValue({ role: 'admin' });
    jest.spyOn(EngineHandler, 'recheck').mockReturnValue(true);
    room = null; lease = { id: 'L', gameId: 'g1', userId: 'u1', purpose: 'analysis' }; revoked = [];
    submit = jest.fn(async () => ({ ok: true, result: { best: null, stats: { nps: 5 } } }));
    transport = { variant: 'multi', threads: 4, inFlight: null };
    jest.spyOn(roomManager, 'getRoomByUser').mockImplementation(() => room);
    jest.spyOn(database, 'getGameById').mockImplementation((id) => (
      id === 'g1' ? row
        : id === 'renju1' ? { ...row, winning_rule: 'renju' }
          : id === 'badsize' ? { ...row, board_size: 99 }
            : id === 'open' ? { ...row, ended_at: null } : undefined
    ));
    const leases = { owned: (id, sid) => (id === 'L' && sid === 's1' ? lease : null), list: () => [lease], revoke: (id) => revoked.push(id) };
    jest.spyOn(EngineHandler, 'getLeaseManager').mockReturnValue(leases);
    jest.spyOn(EngineHandler, 'revokeLease').mockImplementation((id) => revoked.push(id));
    jest.spyOn(EngineHandler, 'getService').mockReturnValue({ submit, transport });
  });
  afterEach(() => { jest.restoreAllMocks(); tournamentGameMap.clear(); ENGINE_OWNER_IDS.clear(); });
  const socket = (id = 's1') => Object.assign(new EventEmitter(), { id, user, sessionId: 'sid' });

  const check = (over = {}) => access.authorize({ user, socket: socket(), gameId: 'g1', purpose: 'accuracy', mode: 'time', preset: 'fast', ...over });
  test.each(['member', 'moderator', 'admin'])('#645 role %s: only a listed account may run Accuracy or Lab', (role) => {
    database.getUserById.mockReturnValue({ role });
    expect([check(), ask('lab'), ask('g1')]).toEqual([true, true, true]);
    ENGINE_OWNER_IDS.clear();
    expect([check(), ask('lab'), ask('g1')]).toEqual(Array(3).fill('ENGINE_FORBIDDEN'));
  });
  test('an unrecognized role is refused even when listed', () => {
    database.getUserById.mockReturnValue({ role: 'unknown' });
    expect(check()).toBe('ENGINE_FORBIDDEN');
  });
  test('#645 a full run is saved once, with the last reading; a partial run is not', async () => {
    Object.assign(lease, { purpose: 'accuracy', mode: 'time', preset: 'fast', nextPly: 0, buildId: 'B', variant: 'single' });
    const next = () => access.analyze(socket(), { leaseId: 'L', gameId: 'g1' }, true);
    const first = await next();
    await next();
    submit.mockResolvedValueOnce({ ok: false, code: 'ENGINE_TIMEOUT' });
    expect(await next()).toEqual({ ok: false, code: 'ENGINE_TIMEOUT' });
    expect(accuracy.save).not.toHaveBeenCalled();
    await next();
    expect(accuracy.save).toHaveBeenCalledTimes(1);
    const saved = accuracy.save.mock.calls[0][0];
    expect(saved).toMatchObject({ gameId: 'g1', replayId: first.replayId, mode: 'time', preset: 'fast' });
    expect(saved.readings.map((r) => r.ply)).toEqual([0, 1, 2]);
    expect(Number.isFinite(saved.seconds)).toBe(true);
  });
  test('#645 a wall opening still counts towards the full run', async () => {
    Object.assign(lease, { purpose: 'accuracy', mode: 'time', preset: 'fast', nextPly: 0 });
    database.getGameById.mockReturnValue({ ...row, walls: [{ x: 0, y: 0 }], moves: JSON.parse(row.moves).slice(0, 2) });
    for (let i = 0; i < 2; i++) await access.analyze(socket(), { leaseId: 'L', gameId: 'g1' }, true);
    expect(accuracy.save.mock.calls[0][0].readings.map((r) => r.winrateBlack)).toEqual([null, null]);
  });
  test('P5 fails closed for invalid sessions, guests, locks, missing accounts and lookup errors', () => {
    const sessions = require('../managers/SessionManager');
    for (const session of [null, { userId: 'u2' }, { ...user, isGuest: true }]) {
      sessions.getValidSession.mockReturnValueOnce(session);
      expect(check()).toBe('ENGINE_FORBIDDEN');
    }
    for (const account of [null, { role: 'admin', locked_at: 'today' }]) {
      database.getUserById.mockReturnValueOnce(account);
      expect(check()).toBe('ENGINE_FORBIDDEN');
    }
    database.getUserById.mockImplementationOnce(() => { throw new Error(); });
    expect(check()).toBe('ENGINE_FORBIDDEN');
  });
  test('P5 rejects private, empty, unfinished, arbitrary and invalid targets', () => {
    for (const color of ['WHITE', 'BLACK']) {
      database.getGameById.mockReturnValueOnce({ ...row, moves: [{ x: 0, y: 0, color: 'BLACK' }, { x: 1, y: 1, color }] });
      expect(check() === true).toBe(color === 'WHITE');
    }
    for (const over of [{ private: true }, { moves: '[]' }, { moves: '[{}]' }, { moves: 'invalid' }]) {
      database.getGameById.mockReturnValueOnce({ ...row, ...over });
      expect(check()).not.toBe(true);
    }
    for (const over of [{ gameId: 'lab' }, { gameId: 'open' }, { mode: 'both' }, { preset: 'max' }, { source: 'other' }]) {
      expect(check(over)).not.toBe(true);
    }
    jest.spyOn(database, 'getTournamentGameById').mockReturnValue({ ...row, moves: JSON.parse(row.moves) });
    expect(check({ source: 'tournament' })).toBe(true);
    tournamentGameMap.set('m', { engine: game('ongoing') });
    expect(check()).toBe(access.IN_LIVE_GAME);
  });
  test('Accuracy requires an explicit supported winning rule in both replay sources', () => {
    const tournament = jest.spyOn(database, 'getTournamentGameById');
    for (const source of [undefined, 'tournament']) {
      const lookup = source ? tournament : database.getGameById;
      for (const winning_rule of [null, undefined, '', 'unknown', 'renju', ['standard']]) {
        lookup.mockReturnValueOnce({ ...row, winning_rule });
        expect(check({ source })).toBe('ENGINE_RULE_UNSUPPORTED');
      }
      for (const winning_rule of ['freestyle', 'standard', 'caro']) {
        lookup.mockReturnValueOnce({ ...row, winning_rule });
        expect(check({ source })).toBe(true);
      }
    }
  });
  test('Accuracy requires distinct wall, portal and stone cells in both replay sources', () => {
    const a = { x: 4, y: 5 }, b = { x: 5, y: 4 };
    const tournament = jest.spyOn(database, 'getTournamentGameById');
    for (const source of [undefined, 'tournament']) {
      const lookup = source ? tournament : database.getGameById;
      const layout = (walls, portals) => {
        lookup.mockReturnValueOnce({ ...row, walls, portals });
        return check({ source });
      };
      expect(layout([], [{ a, b }])).toBe(true);
      for (const [walls, portals] of [
        [[a, a], []], [[a], [{ a, b }]], [[], [{ a, b: a }]],
        [[], [{ a, b }, { a: b, b: { x: 6, y: 6 } }]],
        [[], [{ a: { x: 1, y: 1 }, b }]], [[], [{ a, b: { x: 3, y: 3 } }]],
      ]) expect(layout(walls, portals)).toBe('ENGINE_BAD_STATE');
    }
  });
  test.each([undefined, 'tournament'])('Accuracy checks wall openings for source %s', source => {
    const lookup = source ? jest.spyOn(database, 'getTournamentGameById') : database.getGameById;
    const walls = [{ x: 0, y: 0 }];
    const valid = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 5, y: 4 }];
    for (const [moves, expected] of [
      [valid, true], [valid.slice(0, 1), true], [valid.slice(1), 'ENGINE_BAD_STATE'],
      [[...valid.slice(0, 2), { x: 4, y: 4 }], 'ENGINE_BAD_STATE'],
    ]) {
      lookup.mockReturnValueOnce({ ...row, walls, moves });
      expect(check({ source })).toBe(expected);
    }
  });
  test('Accuracy leaves the wall zone opening blank and resumes at White', async () => {
    Object.assign(lease, { purpose: 'accuracy', mode: 'time', preset: 'fast', nextPly: 0 });
    database.getGameById.mockReturnValue({ ...row, walls: [{ x: 0, y: 0 }], moves: JSON.parse(row.moves).slice(0, 2) });
    const next = () => access.analyze(socket(), { leaseId: 'L', gameId: 'g1' }, true);
    expect(await next()).toMatchObject({ ok: true, ply: 0, total: 2, winrateBlack: null, reached: false });
    expect(submit).not.toHaveBeenCalled();
    expect(await next()).toMatchObject({ ok: true, ply: 1, total: 2 });
    expect(submit.mock.calls[0][1].state.moves).toEqual([{ x: 1, y: 1 }]);
    expect((await next()).code).toBe('ENGINE_STALE');
  });

  test('Accuracy pins replay evidence, rejects changed and post-win histories before submitting', async () => {
    Object.assign(lease, { purpose: 'accuracy', mode: 'time', preset: 'fast', nextPly: 0 });
    const next = () => access.analyze(socket(), { leaseId: 'L', gameId: 'g1' }, true);
    const moves = Array.from({ length: 10 }, (_, i) => ({
      x: 1 + Math.floor(i / 2), y: i % 2, color: i % 2 ? 'WHITE' : 'BLACK',
    }));
    database.getGameById.mockReturnValueOnce({ ...row, moves });
    expect(await next()).toMatchObject({ ok: false, code: 'ENGINE_BAD_STATE' });
    expect(submit).not.toHaveBeenCalled();
    database.getGameById.mockReturnValueOnce({ ...row, moves: moves.slice(0, 9) });
    expect(await next()).toMatchObject({ evidence: { actor: null, color: 'BLACK', choices: 225 } });
    expect(await next()).toMatchObject({ ok: false, code: 'ENGINE_BAD_STATE' });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  test.each(['opening', 'history', 'fallback'])('Accuracy rejects equal-length changes to %s', async change => {
    const source = change === 'fallback' ? 'tournament' : undefined;
    const game = { ...row, moves: [{ x: 0, y: 0, color: 'BLACK' }, { x: 1, y: 0, color: 'WHITE' }],
      tournament_id: source ? 't' : null, opening_record: source ? null : 'ordinary' };
    const rule_set = { ruleSwap2: false };
    jest.spyOn(database, 'getTournamentById').mockReturnValue({ rule_set });
    jest.spyOn(database, 'getTournamentGameById').mockReturnValue(game);
    database.getGameById.mockReturnValue(game);
    Object.assign(lease, { purpose: 'accuracy', source, mode: 'time', preset: 'fast', nextPly: 0 });
    const context = { ...lease, socket: socket(), user };
    const next = () => access.analyze(socket(), { leaseId: 'L', gameId: 'g1' }, true);
    expect(access.authorize(context)).toBe(true);
    expect(await next()).toMatchObject({ replayId: context.replayId, evidence: { actor: 'BLACK', beforeAssignment: false } });
    if (change === 'opening') game.opening_record = 'swap2_pending';
    if (change === 'history') game.moves[1].x++;
    if (change === 'fallback') rule_set.ruleSwap2 = true;
    expect(access.authorize(context)).not.toBe(true);
    expect(await next()).toMatchObject({ ok: false, code: 'ENGINE_BAD_STATE' });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  test('Accuracy jobs advance only on current responses and never take client positions', async () => {
    Object.assign(lease, { purpose: 'accuracy', mode: 'nodes', preset: 'high', nextPly: 0 });
    const next = (over = {}) => access.analyze(socket(), { leaseId: 'L', gameId: 'g1', ...over }, true);
    expect((await next({ ply: 2 })).ok).toBe(false);
    expect((await next({ gameId: 'other' })).ok).toBe(false);
    expect(await next()).toMatchObject({ ply: 0, total: 3, reached: false });
    expect(submit.mock.calls[0][1].state.moves).toEqual([]);
    EngineHandler.recheck.mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(await next()).toEqual({ ok: false, code: 'ENGINE_STALE' });
    expect(lease.nextPly).toBe(1);
  });

  test.each([['g1', true], ['lab', true], ['open', 'ENGINE_FORBIDDEN'], ['none', 'ENGINE_FORBIDDEN'], [undefined, 'ENGINE_FORBIDDEN'], [{}, 'ENGINE_FORBIDDEN']])(
    'saved game %p → %p', (id, want) => expect(ask(id)).toBe(want));
  test('only analysis', () => expect(ask('g1', 'opponent')).toBe('ENGINE_FORBIDDEN'));
  test.each([['ongoing', 'u1', access.IN_LIVE_GAME], ['interrupted', 'u1', access.IN_LIVE_GAME], ['finished', 'u1', true], ['ongoing', 'other', true]])(
    'room game %s seated %s → %p', (status, id, want) => { room = { gameState: game(status, id) }; expect(ask('g1')).toBe(want); expect(ask('lab')).toBe(want); });
  test('a live tournament game refuses too', () => {
    tournamentGameMap.set('m', { engine: game('ongoing') });
    expect(ask('lab')).toBe(access.IN_LIVE_GAME);
  });

  test.each([[undefined, 2], [0, 0], [1, 1], [99, 2], [-1, 2], ['1', 2]])('analyze ply %p searches after %i moves', async (ply, want) => {
    const r = await access.analyze(socket(), { leaseId: 'L', gameId: 'g1', ply });
    expect(r).toMatchObject({ ok: true, ply: want, variant: 'multi', threads: 4 });
    expect(submit.mock.calls[0][1].state.moves).toHaveLength(want);
  });
  test('analyze needs this socket\'s lease and the game the lease is for', async () => {
    expect(await access.analyze(socket('s2'), { leaseId: 'L', gameId: 'g1' })).toEqual({ ok: false, code: 'ENGINE_NO_LEASE' });
    expect(await access.analyze(socket(), null)).toEqual({ ok: false, code: 'ENGINE_NO_LEASE' });
    expect(await access.analyze(socket(), { leaseId: 'L', gameId: 'lab' })).toEqual({ ok: false, code: 'ENGINE_FORBIDDEN' });
    expect(submit).not.toHaveBeenCalled();
  });
  test('a game started since: the job is refused and the lease ends, also without a job', async () => {
    room = { gameState: game('ongoing') };
    expect(await access.analyze(socket(), { leaseId: 'L', gameId: 'g1' })).toEqual({ ok: false, code: access.IN_LIVE_GAME });
    access.sweep();
    expect(revoked).toEqual(['L', 'L']);
    expect(submit).not.toHaveBeenCalled();
  });
  test('sweep leaves other leases alone', () => {
    access.sweep();
    expect(revoked).toEqual([]);
  });
  test('#590: a non-analysis lease survives sweep while its owner plays a live game; analyze refuses it', async () => {
    lease.purpose = 'opponent';
    room = { gameState: game('ongoing') };
    access.sweep();
    expect(await access.analyze(socket(), { leaseId: 'L', gameId: 'g1' })).toEqual({ ok: false, code: 'ENGINE_FORBIDDEN' });
    expect(revoked).toEqual([]);
    expect(submit).not.toHaveBeenCalled();
  });
  test('#590: wire() sets analysis and accuracy authorizers, before or after another purpose is wired', () => {
    jest.restoreAllMocks();
    EngineHandler._reset();
    const calls = [];
    const real = EngineHandler.setAuthorizer;
    jest.spyOn(EngineHandler, 'setAuthorizer').mockImplementation((p, fn) => { calls.push(p); return real(p, fn); });
    const stop = access.wire(new EventEmitter());
    stop();
    expect(calls).toEqual(['analysis', 'accuracy']);
    EngineHandler._reset();
  });
  test('authorize rejects unsupported winning rule (renju) and invalid saved board state up front', () => {
    expect(ask('renju1')).toBe('ENGINE_RULE_UNSUPPORTED');
    expect(ask('badsize')).toBe('ENGINE_BAD_STATE');
  });
  test('analyze rejects with ENGINE_BUSY while transport.inFlight is set without reading DB or submitting', async () => {
    transport.inFlight = 'job-1';
    const dbSpy = jest.spyOn(database, 'getGameById');
    dbSpy.mockClear();
    expect(await access.analyze(socket(), { leaseId: 'L', gameId: 'g1' })).toEqual({ ok: false, code: 'ENGINE_BUSY' });
    expect(dbSpy).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
  test('analyze rejects same-tick concurrent burst before EngineService microtask sets transport.inFlight', async () => {
    const { EngineService } = require('../engine/EngineService');
    const { ClientWasmTransport } = require('../engine/transports/ClientWasmTransport');
    const sent = [];
    const realTransport = new ClientWasmTransport({
      leaseId: 'L', variant: 'multi',
      emit: (ev, data) => sent.push({ ev, data }),
    });
    realTransport.setReady({ cores: 4 });
    const realService = new EngineService({ transport: realTransport });
    EngineHandler.getService.mockReturnValue(realService);
    const dbSpy = jest.spyOn(database, 'getGameById');
    dbSpy.mockClear();

    const sock = socket();
    // Fire two identical analyze calls synchronously in the same tick (transport.inFlight is still null!).
    const p1 = access.analyze(sock, { leaseId: 'L', gameId: 'g1', ply: 1 });
    const p2 = access.analyze(sock, { leaseId: 'L', gameId: 'g1', ply: 1 });
    expect(await p2).toEqual({ ok: false, code: 'ENGINE_BUSY' });
    expect(dbSpy).toHaveBeenCalledTimes(1);

    // Finish the first job and verify the lease accepts a new analyze afterwards.
    await new Promise((r) => setImmediate(r));
    expect(sent).toHaveLength(1);
    realTransport.deliverDone(sent[0].data.jobId, { x: 7, y: 7 });
    expect(await p1).toMatchObject({ ok: true, ply: 1 });
  });
  test('analyze rejects with ENGINE_NOT_READY when transport.ready is false without reading DB', async () => {
    transport.ready = false;
    const dbSpy = jest.spyOn(database, 'getGameById');
    dbSpy.mockClear();
    expect(await access.analyze(socket(), { leaseId: 'L', gameId: 'g1' })).toEqual({ ok: false, code: 'ENGINE_NOT_READY' });
    expect(dbSpy).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
  test('analyze revokes lease and returns ENGINE_IN_LIVE_GAME if a live game starts while submit is pending', async () => {
    submit.mockImplementationOnce(async () => {
      room = { gameState: game('ongoing') };
      return { ok: true, result: { best: null, stats: { nps: 5 } } };
    });
    expect(await access.analyze(socket(), { leaseId: 'L', gameId: 'g1' })).toEqual({ ok: false, code: access.IN_LIVE_GAME });
    expect(revoked).toEqual(['L']);
  });
  test('wired v2:analyze preserves ENGINE_* error codes on rejection and falls back to ENGINE_ERROR otherwise', async () => {
    const io = new EventEmitter();
    jest.spyOn(EngineHandler, 'setAuthorizer').mockImplementation(() => {});
    const stop = access.wire(io);
    try {
      const sock = socket();
      io.emit('connection', sock);
      const { EngineError, ERR } = require('../engine/constants');
      submit.mockRejectedValueOnce(new EngineError(ERR.RULE_UNSUPPORTED, 'renju'));
      const r1 = await new Promise((resolve) => sock.emit('v2:analyze', { leaseId: 'L', gameId: 'g1' }, resolve));
      expect(r1).toEqual({ ok: false, code: ERR.RULE_UNSUPPORTED });

      submit.mockRejectedValueOnce(new Error('unexpected'));
      const r2 = await new Promise((resolve) => sock.emit('v2:analyze', { leaseId: 'L', gameId: 'g1' }, resolve));
      expect(r2).toEqual({ ok: false, code: ERR.ENGINE_ERROR });

      // Already-disconnected socket (e.g. rejected by session:tab_limit in SocketHandler) gets no v2 listeners.
      const dead = Object.assign(socket('dead'), { connected: false, disconnected: true });
      io.emit('connection', dead);
      expect(dead.listenerCount('v2:analyze')).toBe(0);
    } finally {
      stop();
    }
  });
});
