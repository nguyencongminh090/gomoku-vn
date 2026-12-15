'use strict';

/** #645: members request an Accuracy Check, the owner's run answers it. Real SQL and routes; session cookie = user id. */

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../middleware/auth', () => ({
  verifyToken: (req, res, next) => {
    const id = req.headers.cookie;
    if (!id) return res.status(401).json({ code: 'AUTH_REQUIRED' });
    req.user = id === 'guest' ? { userId: 'guest_1', isGuest: true } : { userId: id };
    next();
  },
}));

const express = require('express');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const database = require('../db/database');
const svc = require('../managers/AccuracyService');
const notif = require('../managers/NotificationService');
const roles = require('../utils/roles');
const { accuracyTarget } = require('../v2/engine-access');

const db = database.db;
const NOW = '2026-12-15T00:00:00.000Z';
const MOVES = [{ x: 7, y: 7, color: 'BLACK' }, { x: 8, y: 8, color: 'WHITE' }];
let server;
let base;

function addGame(id, over = {}) {
  const g = { moves: MOVES, ended: NOW, rule: 'freestyle', ...over };
  db.prepare(`INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size, moves, started_at, ended_at, winner, reason, winning_rule)
    VALUES (?, 'r', 'An', 'Binh', 15, ?, ?, ?, 'BLACK', 'resign', ?)`).run(id, JSON.stringify(g.moves), NOW, g.ended, g.rule);
}
const call = async (method, url, as, body) => {
  const res = await fetch(`${base}/api/accuracy${url}`, { method,
    headers: { ...(as ? { cookie: as } : {}), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') };
};
const finish = (gameId, over = {}) => svc.save({ gameId, replayId: accuracyTarget(gameId).replayId, mode: 'time', preset: 'fast', seconds: 9,
  readings: MOVES.map((_, ply) => ({ ply, total: MOVES.length })), ...over });

beforeAll(async () => {
  config.ENGINE_LEASES_ENABLED = true;
  for (const [id, role] of [['owner', 'admin'], ['admin2', 'admin'], ['m1', 'member'], ['m2', 'member']]) {
    db.prepare("INSERT INTO users (id, username, password_hash, display_name, created_at, role) VALUES (?, ?, 'x', ?, ?, ?)").run(id, id, id.toUpperCase(), NOW, role);
  }
  const app = express();
  app.use('/api/accuracy', require('../routes/accuracy'));
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll((done) => { server.close(done); });
beforeEach(() => {
  config.ENGINE_OWNER_IDS.clear();
  config.ENGINE_OWNER_IDS.add('owner');
  db.exec('DELETE FROM accuracy_requests; DELETE FROM accuracy_checks; DELETE FROM notifications; DELETE FROM games;');
  for (const id of ['g1', 'g2', 'g3', 'g4']) addGame(id);
});

test('request → queue → run → the requester is told and sees the result', async () => {
  expect((await call('GET', '/games/g1', 'm1')).body).toEqual({ canRequest: true, status: null, result: null });
  const asked = await call('POST', '/games/g1', 'm1', {});
  expect(asked).toMatchObject({ status: 200, cache: 'no-store', body: { status: 'pending', result: null } });
  expect((await call('GET', '/queue', 'owner')).body).toMatchObject({
    pagination: { total: 1 }, items: [{ gameId: 'g1', source: 'game', black: 'An', white: 'Binh', moves: 2, requesters: ['M1'] }],
  });
  finish('g1');
  expect((await call('GET', '/games/g1', 'm1')).body).toMatchObject({
    status: 'done', result: { version: 'accuracy-v2', mode: 'time', preset: 'fast', seconds: 9, readings: [{ ply: 0 }, { ply: 1 }] },
  });
  expect(notif.list('m1').items).toMatchObject([{ type: 'accuracy_done', payload: { game: { id: 'g1', source: 'game', black: 'An', white: 'Binh' } } }]);
  expect((await call('GET', '/queue', 'owner')).body.items).toEqual([]);
});

test('one check per game: a second member joins it, a repeat request adds nothing', async () => {
  for (const who of ['m1', 'm2', 'm1']) expect((await call('POST', '/games/g1', who, {})).body.status).toBe('pending');
  const { items } = (await call('GET', '/queue', 'owner')).body;
  expect(items).toHaveLength(1);
  expect(items[0].requesters.sort()).toEqual(['M1', 'M2']);
  finish('g1');
  finish('g1', { preset: 'high' }); // a re-run replaces the result without a second notice
  expect(notif.list('m1').items).toHaveLength(1);
  expect(notif.list('m2').items).toHaveLength(1);
  expect((await call('GET', '/games/g1', 'm2')).body.result.preset).toBe('high');
});

test('several finished games each keep their own notice', async () => {
  for (const g of ['g1', 'g2']) await call('POST', `/games/${g}`, 'm1', {});
  finish('g1');
  finish('g2');
  expect(notif.list('m1').items.map((n) => n.payload.game.id)).toEqual(['g2', 'g1']);
});

test('a result belongs to those who asked; asking for a finished check returns it at once', async () => {
  finish('g1');
  expect((await call('GET', '/games/g1', 'm1')).body).toEqual({ canRequest: true, status: null, result: null });
  expect((await call('POST', '/games/g1', 'm1', {})).body).toMatchObject({ status: 'done', result: { preset: 'fast' } });
  expect(notif.list('m1').items).toEqual([]);
  expect((await call('GET', '/games/g1', 'owner')).body.status).toBe('done');
});

test('three pending requests at most; finished ones free a place', async () => {
  for (const g of ['g1', 'g2', 'g3']) expect((await call('POST', `/games/${g}`, 'm1', {})).status).toBe(200);
  expect(await call('POST', '/games/g4', 'm1', {})).toMatchObject({ status: 429, body: { code: 'ACCURACY_LIMIT' } });
  expect((await call('POST', '/games/g1', 'm1', {})).status).toBe(200);
  expect((await call('POST', '/games/g4', 'm2', {})).status).toBe(200);
  finish('g4');
  db.prepare("DELETE FROM accuracy_requests WHERE user_id = 'm2'").run();
  expect((await call('POST', '/games/g4', 'm1', {})).body.status).toBe('done'); // costs the owner nothing
  finish('g1');
  addGame('g5');
  expect((await call('POST', '/games/g5', 'm1', {})).status).toBe(200);
});

test('a declined request leaves the queue and says so', async () => {
  await call('POST', '/games/g1', 'm1', {});
  const { id } = (await call('GET', '/queue', 'owner')).body.items[0];
  expect((await call('POST', `/queue/${id}/decline`, 'owner', {})).status).toBe(200);
  expect(await call('POST', `/queue/${id}/decline`, 'owner', {})).toMatchObject({ status: 404, body: { code: 'ACCURACY_NOT_FOUND' } });
  expect((await call('GET', '/games/g1', 'm1')).body.status).toBe('declined');
  expect((await call('GET', '/queue', 'owner')).body.items).toEqual([]);
});

test.each([[undefined, 401], ['guest', 403], ['m1', 403], ['admin2', 403]])('the queue is closed to %s', async (who, status) => {
  await call('POST', '/games/g1', 'm1', {});
  expect((await call('GET', '/queue', who)).status).toBe(status);
  expect((await call('POST', '/queue/1/decline', who, {})).status).toBe(status);
});
test.each([[undefined, 401], ['guest', 403]])('%s cannot ask', async (who, status) => {
  expect((await call('POST', '/games/g1', who, {})).status).toBe(status);
  expect((await call('GET', '/games/g1', who)).status).toBe(status);
});
test('only the listed account gets the queue permission', () => {
  expect(roles.permissionsOf('owner')).toContain('engine.run');
  expect(roles.permissionsOf('admin2')).not.toContain('engine.run');
  expect(roles.permissionsOf('m1')).toEqual([]);
});

test.each([
  ['unfinished', { ended: null }], ['renju', { rule: 'renju' }], ['of unknown rule', { rule: null }], ['without moves', { moves: [] }],
  ['with a repeated cell', { moves: [MOVES[0], { ...MOVES[0], color: 'WHITE' }] }],
  ['with moves after the win', { moves: Array.from({ length: 10 }, (_, i) => ({ x: 1 + Math.floor(i / 2), y: i % 2, color: i % 2 ? 'WHITE' : 'BLACK' })) }],
])('a game %s cannot be requested', async (_n, over) => {
  addGame('bad', over);
  expect((await call('GET', '/games/bad', 'm1')).body).toEqual({ canRequest: false, status: null, result: null });
  expect(await call('POST', '/games/bad', 'm1', {})).toMatchObject({ status: 404, body: { code: 'ACCURACY_UNAVAILABLE' } });
});
test('a missing game is not requestable', async () => {
  expect((await call('POST', '/games/none', 'm1', {})).status).toBe(404);
});
test('a changed replay drops the old result', async () => {
  await call('POST', '/games/g1', 'm1', {});
  finish('g1');
  db.prepare('UPDATE games SET moves = ? WHERE id = ?').run(JSON.stringify([...MOVES, { x: 9, y: 9, color: 'BLACK' }]), 'g1');
  db.prepare('DELETE FROM game_moves WHERE game_id = ?').run('g1');
  expect((await call('GET', '/games/g1', 'm1')).body).toEqual({ canRequest: true, status: null, result: null });
});

test('with the engine off or no owner nobody can ask, but saved results stay readable', async () => {
  await call('POST', '/games/g1', 'm1', {});
  finish('g1');
  config.ENGINE_OWNER_IDS.clear();
  expect(await call('POST', '/games/g2', 'm1', {})).toMatchObject({ status: 503, body: { code: 'ACCURACY_DISABLED' } });
  expect((await call('GET', '/games/g1', 'm1')).body).toMatchObject({ canRequest: false, status: 'done' });
});
test('deleting an account removes its requests', async () => {
  db.prepare("INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES ('gone', 'gone', 'x', 'Gone', ?)").run(NOW);
  await call('POST', '/games/g1', 'gone', {});
  db.prepare("DELETE FROM users WHERE id = 'gone'").run();
  expect(db.prepare('SELECT COUNT(*) AS n FROM accuracy_requests').get().n).toBe(0);
});
test('a tournament game goes through the same flow', async () => {
  const g = { ...database.getGameById('g1'), moves: MOVES, walls: [], portals: [] };
  jest.spyOn(database, 'getTournamentGameById').mockReturnValue(g);
  expect((await call('POST', '/games/t1', 'm1', { source: 'tournament' })).body.status).toBe('pending');
  expect((await call('GET', '/queue', 'owner')).body.items).toMatchObject([{ gameId: 't1', source: 'tournament', moves: 2, black: 'An' }]);
  svc.save({ gameId: 't1', source: 'tournament', replayId: accuracyTarget('t1', 'tournament').replayId, mode: 'time', preset: 'fast', seconds: 1, readings: [] });
  expect((await call('GET', '/games/t1?source=tournament', 'm1')).body.status).toBe('done');
  expect(notif.list('m1').items[0].payload.game.source).toBe('tournament');
  jest.restoreAllMocks();
});
test('the saved scoring version is the one the client accepts', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../client-v2/src/accuracy-score.ts'), 'utf8');
  expect(/export const version = '([^']+)'/.exec(src)[1]).toBe(svc.VERSION);
});
