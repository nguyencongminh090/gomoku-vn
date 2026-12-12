'use strict';

/**
 * user-last-ip.test.js — migration 031 (users.last_ip + users.last_ip_geo),
 * capture on register/login/socket connect, no-op on unchanged IP/geo,
 * non-downgrade on direct-route sockets, and staff-only visibility.
 */

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/state', () => ({ closeUserSockets: jest.fn(), closeSessionSockets: jest.fn(), dropHeartbeat: jest.fn() }));

const express = require('express');
const http = require('http');
const database = require('../db/database');
const sessionManager = require('../managers/SessionManager');
const authRouter = require('../routes/auth');
const adminRouter = require('../routes/admin');
const { verifySocketToken } = require('../middleware/auth');

const db = database.db;

function rawUser(id) {
  return db.prepare('SELECT last_ip, last_ip_geo, country, city FROM users WHERE id = ?').get(id);
}

describe('users.last_ip + users.last_ip_geo (DB layer)', () => {
  beforeEach(() => {
    db.prepare('DELETE FROM sessions').run();
    db.prepare('DELETE FROM users').run();
  });

  test('migration 031 adds last_ip and last_ip_geo columns', () => {
    const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['last_ip', 'last_ip_geo']));
  });

  test('createUser stores normalized IP/geo and drops placeholder "-"', () => {
    database.createUser({
      id: 'u1', username: 'alice', passwordHash: 'x', displayName: 'Alice',
      createdAt: '2026-12-01T00:00:00.000Z', lastIp: '203.0.113.9', lastIpGeo: 'VN/Hanoi',
    });
    expect(rawUser('u1')).toMatchObject({ last_ip: '203.0.113.9', last_ip_geo: 'VN/Hanoi', country: '', city: '' });

    database.createUser({
      id: 'u2', username: 'bob', passwordHash: 'x', displayName: 'Bob',
      createdAt: '2026-12-01T00:00:00.000Z', lastIp: '-', lastIpGeo: 'VN',
    });
    expect(rawUser('u2')).toMatchObject({ last_ip: null, last_ip_geo: null });
  });

  test('updateUserLastIp writes on change, skips no-ops, avoids city->country downgrade, and preserves profile country/city', () => {
    database.createUser({
      id: 'u1', username: 'alice', passwordHash: 'x', displayName: 'Alice',
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    database.updateProfile('u1', { country: 'JP', city: 'Tokyo' });

    // First write from NULL
    expect(database.updateUserLastIp('u1', '203.0.113.9', 'VN').changes).toBe(1);
    expect(rawUser('u1')).toEqual({ last_ip: '203.0.113.9', last_ip_geo: 'VN', country: 'JP', city: 'Tokyo' });

    // Upgrade country -> country/city for same IP
    expect(database.updateUserLastIp('u1', '203.0.113.9', 'VN/Hanoi').changes).toBe(1);
    expect(rawUser('u1')).toMatchObject({ last_ip: '203.0.113.9', last_ip_geo: 'VN/Hanoi' });

    // Identical IP + geo -> 0 writes
    expect(database.updateUserLastIp('u1', '203.0.113.9', 'VN/Hanoi').changes).toBe(0);

    // Same IP with coarser country (direct route) or missing geo -> keeps VN/Hanoi, 0 writes
    expect(database.updateUserLastIp('u1', '203.0.113.9', 'VN').changes).toBe(0);
    expect(database.updateUserLastIp('u1', '203.0.113.9', null).changes).toBe(0);
    expect(database.updateUserLastIp('u1', '203.0.113.9', '-').changes).toBe(0);
    expect(rawUser('u1')).toMatchObject({ last_ip: '203.0.113.9', last_ip_geo: 'VN/Hanoi' });

    // Missing/placeholder IP never wipes existing data
    expect(database.updateUserLastIp('u1', '-', 'US').changes).toBe(0);
    expect(database.updateUserLastIp('u1', null, 'US').changes).toBe(0);
    expect(rawUser('u1')).toMatchObject({ last_ip: '203.0.113.9', last_ip_geo: 'VN/Hanoi' });

    // IP changes -> replaces both IP and geo (even when new geo is null)
    expect(database.updateUserLastIp('u1', '198.51.100.42', 'SG').changes).toBe(1);
    expect(rawUser('u1')).toMatchObject({ last_ip: '198.51.100.42', last_ip_geo: 'SG' });

    expect(database.updateUserLastIp('u1', '198.51.100.99', '-').changes).toBe(1);
    expect(rawUser('u1')).toEqual({ last_ip: '198.51.100.99', last_ip_geo: null, country: 'JP', city: 'Tokyo' });
  });

  test('public profile queries never expose last_ip or last_ip_geo', () => {
    database.createUser({
      id: 'u1', username: 'alice', passwordHash: 'x', displayName: 'Alice',
      createdAt: '2026-12-01T00:00:00.000Z', lastIp: '203.0.113.9', lastIpGeo: 'VN/Hanoi',
    });
    const byId = database.getProfileById('u1');
    const byName = database.getProfileByUsername('alice');
    expect(byId).not.toHaveProperty('last_ip');
    expect(byId).not.toHaveProperty('last_ip_geo');
    expect(byName).not.toHaveProperty('last_ip');
    expect(byName).not.toHaveProperty('last_ip_geo');
  });
});

describe('HTTP auth + admin endpoints', () => {
  let server, base;

  beforeAll(async () => {
    const app = express();
    app.set('trust proxy', 'loopback');
    app.use(express.json());
    app.use('/api/auth', authRouter);
    app.use('/api/admin', adminRouter);
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => new Promise((r) => server.close(r)));

  beforeEach(() => {
    db.prepare('DELETE FROM admin_edges').run();
    db.prepare('DELETE FROM sessions').run();
    db.prepare('DELETE FROM users').run();
  });

  test('register and login record IP + geo, keep auth body free of IP, and expose them to admins only', async () => {
    const regRes = await fetch(base + '/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.10',
        'cf-ipcountry': 'VN',
        'cf-ipcity': 'Hanoi',
      },
      body: JSON.stringify({ username: 'player1', password: 'password123', displayName: 'Player One' }),
    });
    expect(regRes.status).toBe(201);
    const regBody = await regRes.json();
    const uid = regBody.user.userId;
    expect(JSON.stringify(regBody)).not.toContain('203.0.113.10');
    expect(rawUser(uid)).toMatchObject({ last_ip: '203.0.113.10', last_ip_geo: 'VN/Hanoi' });

    // Login from a different IP/location updates both columns
    const loginRes = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '198.51.100.77',
        'cf-ipcountry': 'US',
        'cf-ipcity': 'San Jose',
      },
      body: JSON.stringify({ username: 'player1', password: 'password123' }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(JSON.stringify(loginBody)).not.toContain('198.51.100.77');
    expect(rawUser(uid)).toMatchObject({ last_ip: '198.51.100.77', last_ip_geo: 'US/San Jose' });

    // Admin sees lastIp + lastIpGeo on list and detail; regular member gets 403
    database.createUser({
      id: 'adm1', username: 'admin1', passwordHash: 'x', displayName: 'Admin',
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    db.prepare("UPDATE users SET role = 'admin' WHERE id = 'adm1'").run();
    const admSess = sessionManager.createSession({ userId: 'adm1', displayName: 'Admin', isGuest: false });
    const memSess = sessionManager.createSession({ userId: uid, displayName: 'Player One', isGuest: false });

    const forbidden = await fetch(base + '/api/admin/users', { headers: { cookie: `gvn_session=${memSess.id}` } });
    expect(forbidden.status).toBe(403);

    const listRes = await fetch(base + '/api/admin/users', { headers: { cookie: `gvn_session=${admSess.id}` } });
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()).users.find((u) => u.id === uid);
    expect(listed).toMatchObject({ lastIp: '198.51.100.77', lastIpGeo: 'US/San Jose' });

    const detailRes = await fetch(base + `/api/admin/users/${uid}`, { headers: { cookie: `gvn_session=${admSess.id}` } });
    expect(detailRes.status).toBe(200);
    expect((await detailRes.json()).user).toMatchObject({ lastIp: '198.51.100.77', lastIpGeo: 'US/San Jose' });
  });
});

describe('verifySocketToken IP recording', () => {
  beforeEach(() => {
    db.prepare('DELETE FROM sessions').run();
    db.prepare('DELETE FROM users').run();
  });

  test('updates last_ip and last_ip_geo for registered users on socket connect, skips guests', () => {
    database.createUser({
      id: 'u1', username: 'alice', passwordHash: 'x', displayName: 'Alice',
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    const userSess = sessionManager.createSession({ userId: 'u1', displayName: 'Alice', isGuest: false });
    const guestSess = sessionManager.createSession({ userId: 'guest_1234', displayName: 'guest1234', isGuest: true });

    const next = jest.fn();
    verifySocketToken({
      handshake: {
        query: { gvn_t: require('../socket/socket-ticket').issueTicket(userSess.id, 'cf') },
        address: '127.0.0.1',
        headers: {
          cookie: `gvn_session=${userSess.id}`,
          'cf-connecting-ip': '203.0.113.55',
          'cf-ipcountry': 'VN',
          'cf-ipcity': 'Da Nang',
        },
        auth: {},
      },
      data: {},
    }, next);
    expect(next).toHaveBeenCalledWith();
    expect(rawUser('u1')).toMatchObject({ last_ip: '203.0.113.55', last_ip_geo: 'VN/Da Nang' });

    // Guest socket succeeds and does not throw or touch users
    const guestNext = jest.fn();
    verifySocketToken({
      handshake: {
        query: { gvn_t: require('../socket/socket-ticket').issueTicket(guestSess.id, 'cf') },
        address: '127.0.0.1',
        headers: {
          cookie: `gvn_session=${guestSess.id}`,
          'cf-connecting-ip': '203.0.113.88',
          'cf-ipcountry': 'VN',
        },
        auth: {},
      },
      data: {},
    }, guestNext);
    expect(guestNext).toHaveBeenCalledWith();
  });

  test('direct-route socket records restored country and avoids downgrading city on same IP', () => {
    const prevPort = process.env.DIRECT_SOCKET_PORT;
    const prevUrl = process.env.DIRECT_SOCKET_URL;
    process.env.DIRECT_SOCKET_PORT = '3443';
    process.env.DIRECT_SOCKET_URL = 'https://direct.example.test';
    try {
      database.createUser({
        id: 'u2', username: 'bob', passwordHash: 'x', displayName: 'Bob',
        createdAt: '2026-12-01T00:00:00.000Z',
      });
      const sess = sessionManager.createSession({ userId: 'u2', displayName: 'Bob', isGuest: false });

      const next1 = jest.fn();
      verifySocketToken({
        request: { socket: { localPort: 3443 }, gvnDirect: { sessionId: sess.id, country: 'VN' } },
        handshake: { address: '203.0.113.77', headers: {}, auth: {} },
        data: {},
      }, next1);
      expect(next1).toHaveBeenCalledWith();
      expect(rawUser('u2')).toMatchObject({ last_ip: '203.0.113.77', last_ip_geo: 'VN' });

      // Upgrade to city via Cloudflare, then reconnect via direct route on same IP -> keeps VN/Hanoi
      database.updateUserLastIp('u2', '203.0.113.77', 'VN/Hanoi');
      const next2 = jest.fn();
      verifySocketToken({
        request: { socket: { localPort: 3443 }, gvnDirect: { sessionId: sess.id, country: 'VN' } },
        handshake: { address: '203.0.113.77', headers: {}, auth: {} },
        data: {},
      }, next2);
      expect(next2).toHaveBeenCalledWith();
      expect(rawUser('u2')).toMatchObject({ last_ip: '203.0.113.77', last_ip_geo: 'VN/Hanoi' });
    } finally {
      if (prevPort === undefined) delete process.env.DIRECT_SOCKET_PORT; else process.env.DIRECT_SOCKET_PORT = prevPort;
      if (prevUrl === undefined) delete process.env.DIRECT_SOCKET_URL; else process.env.DIRECT_SOCKET_URL = prevUrl;
    }
  });

  test('DB failure inside recordUserIp never breaks authentication', () => {
    const spy = jest.spyOn(database, 'updateUserLastIp').mockImplementationOnce(() => {
      throw new Error('SQLITE_BUSY');
    });
    expect(() => sessionManager.recordUserIp('u1', '203.0.113.1', 'VN')).not.toThrow();
    spy.mockRestore();
  });
});

describe('user_ip_history (migration 032): every IP a user has used', () => {
  const T0 = Date.parse('2026-12-03T00:00:00.000Z');
  const HOUR = 3600 * 1000;
  const hist = (id) => db.prepare('SELECT ip, geo, first_seen, last_seen, seen_count FROM user_ip_history WHERE user_id = ? ORDER BY ip').all(id);
  const mk = (id) => database.createUser({ id, username: id, passwordHash: 'x', displayName: id, createdAt: '2026-12-01T00:00:00.000Z' });

  beforeEach(() => {
    db.prepare('DELETE FROM user_ip_history').run();
    db.prepare('DELETE FROM sessions').run();
    db.prepare('DELETE FROM users').run();
  });

  test('keeps each distinct IP; last_ip is only the latest', () => {
    mk('u1');
    database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0);
    database.addUserIpHistory('u1', '203.0.113.2', 'JP', T0 + 1);
    expect(hist('u1').map((r) => r.ip)).toEqual(['203.0.113.1', '203.0.113.2']);
  });

  test('updateUserLastIp and createUser feed the history', () => {
    database.createUser({ id: 'u2', username: 'u2', passwordHash: 'x', displayName: 'u2', createdAt: 'x', lastIp: '198.51.100.7', lastIpGeo: 'VN' });
    database.updateUserLastIp('u2', '198.51.100.8', 'VN/Hanoi');
    expect(hist('u2').map((r) => r.ip)).toEqual(['198.51.100.7', '198.51.100.8']);
    expect(rawUser('u2').last_ip).toBe('198.51.100.8');
  });

  test('a known IP is refreshed at most hourly (write bound) and counts refreshes', () => {
    mk('u1');
    database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0);
    expect(database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0 + 59 * 60 * 1000).changes).toBe(0);
    expect(database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0 + HOUR).changes).toBe(1);
    expect(hist('u1')[0]).toMatchObject({ seen_count: 2, first_seen: new Date(T0).toISOString(), last_seen: new Date(T0 + HOUR).toISOString() });
  });

  test('geo upgrades to a city but never downgrades', () => {
    mk('u1');
    database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0);
    database.addUserIpHistory('u1', '203.0.113.1', 'VN/Hanoi', T0 + HOUR);
    expect(hist('u1')[0].geo).toBe('VN/Hanoi');
    database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0 + 2 * HOUR);
    database.addUserIpHistory('u1', '203.0.113.1', null, T0 + 3 * HOUR);
    expect(hist('u1')[0].geo).toBe('VN/Hanoi');
  });

  test('ignores empty/placeholder IP and unknown user ids are rejected by the FK', () => {
    mk('u1');
    expect(database.addUserIpHistory('u1', '-', 'VN', T0).changes).toBe(0);
    expect(database.addUserIpHistory('u1', null, 'VN', T0).changes).toBe(0);
    expect(() => database.addUserIpHistory('ghost', '203.0.113.1', 'VN', T0)).toThrow();
  });

  test('capped at 50 IPs per user: oldest by last_seen dropped', () => {
    mk('u1'); mk('u2');
    for (let i = 0; i < 52; i++) database.addUserIpHistory('u1', `203.0.113.${i}`, 'VN', T0 + i * 1000);
    database.addUserIpHistory('u2', '198.51.100.1', 'VN', T0);
    const ips = hist('u1').map((r) => r.ip);
    expect(ips).toHaveLength(50);
    expect(ips).not.toContain('203.0.113.0');
    expect(ips).not.toContain('203.0.113.1');
    expect(ips).toContain('203.0.113.51');
    expect(hist('u2')).toHaveLength(1);
  });

  test('deleting a user removes their history', () => {
    mk('u1');
    database.addUserIpHistory('u1', '203.0.113.1', 'VN', T0);
    db.prepare('DELETE FROM users WHERE id = ?').run('u1');
    expect(hist('u1')).toEqual([]);
  });
});
