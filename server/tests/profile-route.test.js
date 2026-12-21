'use strict';

/**
 * profile-route.test.js — /api/profile (#177): upload safety, privacy opt-outs,
 * edit validation. Real SQL on an in-memory DB; avatars go to a temp dir.
 */

jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'setTimeout', 'clearTimeout'] });

const os = require('os');
const fs = require('fs');
const path = require('path');

process.env.AVATAR_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'avatars-'));

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
// "Session" = the raw cookie header; its value is the user id ('' = guest).
jest.mock('../utils/session-cookie', () => ({ readSessionIdFromHeader: (h) => h || null }));
jest.mock('../managers/SessionManager', () => ({
  getValidSession: (sid) => (sid === 'none' ? null : { userId: sid === 'guest' ? null : sid }),
}));
jest.mock('../middleware/auth', () => ({
  verifyToken: (req, res, next) => {
    if (!req.headers.cookie || req.headers.cookie === 'none') return res.status(401).json({ code: 'AUTH_REQUIRED' });
    req.user = { userId: req.headers.cookie === 'guest' ? null : req.headers.cookie };
    next();
  },
}));

const express = require('express');
const http = require('http');
const sharp = require('sharp');
const database = require('../db/database');
const profileRouter = require('../routes/profile');

const UID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-10-09T00:00:00.000Z';

let server, base;

function req(method, urlPath, { cookie, body, type } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (type) headers['content-type'] = type;
    if (body) headers['content-length'] = Buffer.byteLength(body);
    const r = http.request(base + urlPath, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(raw.toString()); } catch (_) { /* binary */ }
        resolve({ status: res.statusCode, json, raw, headers: res.headers });
      });
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

beforeAll(async () => {
  require('./helpers/winner-color-trigger').installWinnerColorTrigger(database.db);
  const add = (id, name) => database.db.prepare(
    `INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?, ?, 'x', ?, ?)`
  ).run(id, name, name, NOW);
  add(UID, 'alice');
  add(OTHER, 'bob');
  database.db.prepare(
    `INSERT INTO games (id, room_id, black_player_id, white_player_id, black_player_name, white_player_name, winner, reason, board_size, started_at, ended_at)
     VALUES ('g1', '#A', ?, ?, 'alice', 'bob', 'BLACK', 'normal', 15, ?, ?)`
  ).run(UID, OTHER, NOW, NOW);

  const app = express();
  app.use('/api/profile', profileRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

async function bigPng() {
  // Noisy 1600x900 image → forces the quality ladder.
  const raw = Buffer.alloc(1600 * 900 * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  return sharp(raw, { raw: { width: 1600, height: 900, channels: 3 } }).png().toBuffer();
}

describe('avatar upload', () => {
  it('re-encodes to a 256x256 WebP under the byte cap and serves it', async () => {
    const r = await req('POST', '/api/profile/avatar', { cookie: UID, body: await bigPng(), type: 'application/octet-stream' });
    expect(r.status).toBe(200);
    expect(r.json.bytes).toBeLessThanOrEqual(30 * 1024);
    const stored = fs.readFileSync(path.join(process.env.AVATAR_DIR, `${UID}.webp`));
    const meta = await sharp(stored).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 256, 256]);

    const got = await req('GET', r.json.avatarUrl);
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('image/webp');
    expect(got.headers['cache-control']).toContain('immutable');
  });

  it('rejects non-images (even with an image content-type)', async () => {
    const r = await req('POST', '/api/profile/avatar', { cookie: UID, body: '<svg onload=alert(1)>', type: 'image/png' });
    expect(r.status).toBe(415);
  });

  it('rejects SVG', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
    expect((await req('POST', '/api/profile/avatar', { cookie: UID, body: svg, type: 'image/svg+xml' })).status).toBe(415);
  });

  it('rejects input over 2 MB', async () => {
    const r = await req('POST', '/api/profile/avatar', { cookie: UID, body: Buffer.alloc(2 * 1024 * 1024 + 10), type: 'image/png' });
    expect(r.status).toBe(413);
  });

  it('requires a member session', async () => {
    expect((await req('POST', '/api/profile/avatar', { body: 'x' })).status).toBe(401);
    expect((await req('POST', '/api/profile/avatar', { cookie: 'guest', body: 'x' })).status).toBe(403);
  });

  it('does not serve non-uuid or missing avatar names', async () => {
    expect((await req('GET', '/api/profile/avatar/..%2F..%2Fetc%2Fpasswd.webp')).status).toBe(404);
    expect((await req('GET', `/api/profile/avatar/${OTHER}.webp`)).status).toBe(404);
  });

  it('DELETE removes the file and clears avatarUrl', async () => {
    const r = await req('DELETE', '/api/profile/avatar', { cookie: UID });
    expect(r.status).toBe(200);
    expect(fs.existsSync(path.join(process.env.AVATAR_DIR, `${UID}.webp`))).toBe(false);
    expect((await req('GET', '/api/profile/alice')).json.avatarUrl).toBeNull();
  });
});

describe('profile read + privacy', () => {
  it('404 for unknown user; username match is case-insensitive', async () => {
    expect((await req('GET', '/api/profile/nobody')).status).toBe(404);
    expect((await req('GET', '/api/profile/ALICE')).json.username).toBe('alice');
  });

  it('shows stats + recent games by default, never exposes password hash or ids of others', async () => {
    const r = await req('GET', '/api/profile/alice');
    expect(r.json.stats).toEqual({ games: 1, wins: 1, draws: 0 });
    expect(r.json.opponents[0]).toEqual({ name: expect.any(String), username: 'bob', games: 1, wins: 1, draws: 0, losses: 0 });
    expect(JSON.stringify(r.json)).not.toMatch(/password|"x"/);
    expect(r.json.isSelf).toBe(false);
    expect(r.json).not.toHaveProperty('privacy');
  });

  it("opponent's view of the same game is a loss", async () => {
    expect((await req('GET', '/api/profile/bob')).json.opponents[0]).toMatchObject({ wins: 0, losses: 1 });
  });

  it('PUT validates bio and flags, then hides history/bio from others but not from self', async () => {
    expect((await req('PUT', '/api/profile', { cookie: UID, type: 'application/json', body: JSON.stringify({ bio: 'x'.repeat(281) }) })).status).toBe(400);
    expect((await req('PUT', '/api/profile', { cookie: UID, type: 'application/json', body: JSON.stringify({ hideBio: 'yes' }) })).status).toBe(400);
    const ok = await req('PUT', '/api/profile', { cookie: UID, type: 'application/json', body: JSON.stringify({ bio: ' hello ', hideHistory: true, hideBio: true }) });
    expect(ok.status).toBe(200);

    const pub = (await req('GET', '/api/profile/alice')).json;
    expect(pub.bio).toBeNull();
    expect(pub.stats).toBeNull();
    expect(pub.opponents).toEqual([]);
    expect(pub.opponentTotal).toBe(0);

    const me = (await req('GET', '/api/profile/alice', { cookie: UID })).json;
    expect(me).toMatchObject({ isSelf: true, bio: 'hello', privacy: { hideHistory: true, hideBio: true } });
    expect(me.stats.games).toBe(1);

    const other = (await req('GET', '/api/profile/alice', { cookie: OTHER })).json;
    expect(other.stats).toBeNull();
  });

  it('PUT validates and stores location + audience gates; defaults are permissive (#199)', async () => {
    const put = (body) => req('PUT', '/api/profile', { cookie: UID, type: 'application/json', body: JSON.stringify(body) });
    const prefs = async () => (await req('GET', '/api/profile/prefs', { cookie: UID })).json;
    expect(await prefs()).toMatchObject({ country: '', city: '', whoCanDm: 'everyone', whoCanChallenge: 'everyone', whoCanFriend: 'everyone', hideOnline: false });
    for (const bad of [{ country: 'vn' }, { country: 'VNM' }, { country: 5 }, { city: 'x'.repeat(41) }, { city: '<b>' }, { city: 'a\nb' },
      { whoCanDm: 'all' }, { whoCanChallenge: true }, { whoCanFriend: '' }, { hideOnline: 'yes' }]) {
      expect((await put(bad)).status).toBe(400);
    }
    expect((await put({ city: 'x'.repeat(40), country: '' })).status).toBe(200);
    expect((await put({ country: 'VN', city: ' Hà Nội ', whoCanDm: 'friends', whoCanChallenge: 'nobody', whoCanFriend: 'friends', hideOnline: true })).status).toBe(200);
    expect(await prefs()).toMatchObject({ country: 'VN', city: 'Hà Nội', whoCanDm: 'friends', whoCanChallenge: 'nobody', whoCanFriend: 'friends', hideOnline: true });
    const me = (await req('GET', '/api/profile/alice', { cookie: UID })).json;
    expect(me.privacy).toMatchObject({ country: 'VN', whoCanDm: 'friends', hideOnline: true });
    expect((await req('GET', '/api/profile/alice')).json.privacy).toBeUndefined();
    expect((await req('GET', '/api/profile/prefs', { cookie: OTHER })).json.whoCanDm).toBe('everyone');
    // hideOnline reaches the live presence list
    const st = require('../socket/state');
    const sock = { id: 'sock-alice', user: { userId: UID, displayName: 'Alice', isGuest: false } };
    st.trackSocket(sock);
    await put({ hideOnline: true });
    expect(st.getOnlineUsersList().map((u) => u.userId)).not.toContain(UID);
    await put({ hideOnline: false });
    expect(st.getOnlineUsersList().map((u) => u.userId)).toContain(UID);
    st.untrackSocket(sock);
  });

  it('GET exposes what the viewer may do (`can`) — members only, never for self or anonymous (#199)', async () => {
    const get = (cookie) => req('GET', '/api/profile/alice', cookie ? { cookie } : {});
    await req('PUT', '/api/profile', { cookie: UID, type: 'application/json', body: JSON.stringify({ whoCanDm: 'nobody', whoCanChallenge: 'friends', whoCanFriend: 'everyone' }) });
    expect((await get(OTHER)).json.can).toEqual({ dm: false, challenge: false, friend: true });
    expect((await get(UID)).json.can).toBeUndefined();
    expect((await get()).json.can).toBeUndefined();
    await req('PUT', '/api/profile', { cookie: UID, type: 'application/json', body: JSON.stringify({ whoCanDm: 'everyone', whoCanChallenge: 'everyone', whoCanFriend: 'everyone' }) });
  });

  it('PUT requires a member session', async () => {
    expect((await req('PUT', '/api/profile', { type: 'application/json', body: '{}' })).status).toBe(401);
    expect((await req('PUT', '/api/profile', { cookie: 'guest', type: 'application/json', body: '{}' })).status).toBe(403);
  });
});

describe('profile clubs', () => {
  it('lists the clubs a user belongs to (confirmed roles only)', async () => {
    const { db } = database;
    db.prepare("INSERT INTO clubs (id, slug, name, description, join_policy, owner_id, created_at) VALUES ('c1', 'k1', 'K1', '', 'open', ?, ?)").run(UID, NOW);
    db.prepare("INSERT INTO club_members VALUES ('c1', ?, 'owner', ?)").run(UID, NOW);
    db.prepare("INSERT INTO club_members VALUES ('c1', ?, 'pending', ?)").run(OTHER, NOW);
    expect((await req('GET', '/api/profile/alice')).json.clubs).toEqual([{ slug: 'k1', name: 'K1', color: 'blue', tag: '', role: 'owner', members: 1, avatarUrl: null }]);
    expect((await req('GET', '/api/profile/bob')).json.clubs).toEqual([]);
  });
});

describe('room defaults (F402)', () => {
  it('null until a room was created, then returns what was saved; per user', async () => {
    const prefs = async (c) => (await req('GET', '/api/profile/prefs', { cookie: c })).json.roomDefaults;
    expect(await prefs(UID)).toBeNull();
    const s = { boardSize: 19, winningRule: 'caro', ranked: false, ruleWall: false, rulePortal: false, ruleSwap2: true, timerMode: 'blitz', timerSeconds: 180, timerIncrementSeconds: 2 };
    database.setLastRoomSettings(UID, s);
    expect(await prefs(UID)).toEqual(s);
    expect(await prefs(OTHER)).toBeNull();
    database.setLastRoomSettings(UID, { ...s, boardSize: 15 });
    expect((await prefs(UID)).boardSize).toBe(15);
  });
  it('hasClubs (F453): true for a confirmed member, false for a pending applicant', async () => {
    const { db } = database;
    db.prepare("INSERT OR IGNORE INTO clubs (id, slug, name, description, join_policy, owner_id, created_at) VALUES ('c1', 'k1', 'K1', '', 'open', ?, ?)").run(UID, NOW);
    db.prepare("INSERT OR IGNORE INTO club_members VALUES ('c1', ?, 'owner', ?)").run(UID, NOW);
    db.prepare("INSERT OR IGNORE INTO club_members VALUES ('c1', ?, 'pending', ?)").run(OTHER, NOW);
    expect((await req('GET', '/api/profile/prefs', { cookie: UID })).json.hasClubs).toBe(true);
    expect((await req('GET', '/api/profile/prefs', { cookie: OTHER })).json.hasClubs).toBe(false);
  });
  it('a corrupt stored value reads as null, not a 500', async () => {
    database.db.prepare('UPDATE users SET last_room_settings = ? WHERE id = ?').run('{nope', OTHER);
    expect((await req('GET', '/api/profile/prefs', { cookie: OTHER })).json.roomDefaults).toBeNull();
  });
});

describe('ui skin preference', () => {
  const put = (body, cookie = UID) => req('PUT', '/api/profile', { cookie, type: 'application/json', body: JSON.stringify(body) });

  it('defaults to arena, saves a valid skin, rejects unknown ones', async () => {
    expect((await req('GET', '/api/profile/prefs', { cookie: UID })).json.uiSkin).toBe('arena');
    expect((await put({ uiSkin: 'zen' })).status).toBe(200);
    expect((await req('GET', '/api/profile/prefs', { cookie: UID })).json.uiSkin).toBe('zen');
    expect((await put({ uiSkin: 'neon' })).json.code).toBe('SKIN_INVALID');
    expect((await req('GET', '/api/profile/prefs', { cookie: UID })).json.uiSkin).toBe('zen');
  });

  it('is per user and needs a member session; "prefs" is not read as a username', async () => {
    expect((await req('GET', '/api/profile/prefs', { cookie: OTHER })).json.uiSkin).toBe('arena');
    expect((await req('GET', '/api/profile/prefs')).status).toBe(401);
    expect((await req('GET', '/api/profile/prefs', { cookie: 'guest' })).status).toBe(403);
  });
});

describe('rating history (#190)', () => {
  const hist = (uid, cat, before, after, daysAgo) => database.db.prepare(
    `INSERT INTO rating_history (user_id, category, game_id, opponent_id, score, rating_before, rating_after, rd_before, rd_after, created_at)
     VALUES (?, ?, 'g', '${OTHER}', 1, ?, ?, 80, 80, ?)`
  ).run(uid, cat, before, after, new Date(Date.now() - daysAgo * 86400000).toISOString());

  beforeAll(() => {
    database.db.prepare("INSERT INTO ratings (user_id, category, rating, rd, volatility, games, updated_at) VALUES (?, 'caro', 1620, 80, 0.06, 25, ?)").run(OTHER, NOW);
    hist(OTHER, 'caro', 1500, 1530, 40);   // in 90 days, outside 7
    hist(OTHER, 'caro', 1530, 1600, 5);    // +70 this week
    hist(OTHER, 'caro', 1600, 1620, 1);    // +20 → +90
    hist(OTHER, 'caro', 1400, 1700, 200);  // peak outside the window, still all-time
  });

  it('profile ratings carry the weekly change', async () => {
    const r = (await req('GET', '/api/profile/bob')).json.ratings.find((x) => x.category === 'caro');
    expect(r.delta7).toBe(90);
  });

  it('returns the curve oldest-first starting from the pre-game rating, plus all-time peak', async () => {
    const r = (await req('GET', '/api/profile/bob/rating-history?category=caro&days=90')).json;
    expect(r.points.map((p) => p.rating)).toEqual([1500, 1530, 1600, 1620]);
    expect(r.peak).toBe(1700);
    expect(r.hidden).toBe(false);
  });

  it('days is clamped and unknown category falls back; empty history is an empty curve', async () => {
    expect((await req('GET', '/api/profile/bob/rating-history?category=nope&days=99999')).json.days).toBe(365);
    const none = (await req('GET', '/api/profile/alice/rating-history?category=caro')).json;
    expect(none.points).toEqual([]);
    expect((await req('GET', '/api/profile/nobody/rating-history')).status).toBe(404);
  });

  it('thins long histories to at most 120 points', async () => {
    const ins = database.db.prepare(`INSERT INTO rating_history (user_id, category, game_id, opponent_id, score, rating_before, rating_after, rd_before, rd_after, created_at) VALUES (?, 'freestyle', 'g', '${OTHER}', 1, 1500, 1501, 80, 80, ?)`);
    database.db.transaction(() => { for (let i = 0; i < 400; i++) ins.run(OTHER, new Date(Date.now() - 3600000).toISOString()); })();
    expect((await req('GET', '/api/profile/bob/rating-history?category=freestyle')).json.points.length).toBe(120);
  });

  it('hide_history withholds both the curve and weekly change from others, not from the owner', async () => {
    database.db.prepare('UPDATE users SET hide_history = 1 WHERE id = ?').run(OTHER);
    const pub = (await req('GET', '/api/profile/bob/rating-history?category=caro')).json;
    expect(pub).toMatchObject({ hidden: true, points: [], peak: null });
    expect((await req('GET', '/api/profile/bob')).json.ratings.find((x) => x.category === 'caro').delta7).toBeNull();
    const own = (await req('GET', '/api/profile/bob/rating-history?category=caro', { cookie: OTHER })).json;
    expect(own.hidden).toBe(false);
    expect(own.points.length).toBeGreaterThan(0);
    database.db.prepare('UPDATE users SET hide_history = 0 WHERE id = ?').run(OTHER);
  });
});

describe('streak + badges from rated games (#199)', () => {
  const CAROL = '33333333-3333-4333-8333-333333333333';
  const DAVE = '44444444-4444-4444-8444-444444444444';
  let n = 0;
  // winner: 'BLACK' = carol wins (she plays black), 'WHITE' = dave wins
  const game = (winner, { ranked = 1, ended = true } = {}) => {
    n++;
    const at = new Date(Date.UTC(2026, 9, 1, 0, n)).toISOString();
    database.db.prepare(
      `INSERT INTO games (id, room_id, black_player_id, white_player_id, black_player_name, white_player_name, winner, reason, board_size, started_at, ended_at, ranked)
       VALUES (?, '#R', ?, ?, 'carol', 'dave', ?, 'normal', 15, ?, ?, ?)`
    ).run('rg' + n, CAROL, DAVE, winner, at, ended ? at : null, ranked);
  };
  const profile = async (as) => (await req('GET', '/api/profile/carol', as ? { cookie: as } : {})).json;

  beforeAll(() => {
    for (const [id, name] of [[CAROL, 'carol'], [DAVE, 'dave']]) {
      database.db.prepare("INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?, ?, 'x', ?, ?)").run(id, name, name, NOW);
    }
    database.db.prepare("INSERT INTO ratings (user_id, category, rating, rd, volatility, games, updated_at) VALUES (?, 'renju', 1820, 190, 0.06, 3, ?)").run(CAROL, NOW);
    // oldest → newest: W W L W W W, plus noise that must not count: an unranked win, an unfinished ranked game, a ranked draw is below
    game('BLACK'); game('BLACK'); game('WHITE'); game('BLACK'); game('BLACK'); game('BLACK');
    game('BLACK', { ranked: 0 });              // unranked win (even newer) is ignored
    game('BLACK', { ended: false });           // unfinished is ignored
  });

  it('keeps placement visible without awarding a top-tier badge in a small pool', async () => {
    const p = await profile();
    expect(p.ratings).toContainEqual(expect.objectContaining({ rank: 1, provisional: true }));
    expect(p.badges).toEqual(['first_win']);
  });

  it('counts only finished rated games: current 3, best 3, first_win badge', async () => {
    const p = await profile();
    expect(p.streak).toEqual({ current: 3, best: 3 });
    expect(p.badges).toEqual(['first_win']);
  });

  it('a newer rated draw ends the current streak but not the best', async () => {
    game('draw');
    expect((await profile()).streak).toEqual({ current: 0, best: 3 });
  });

  it('keeps settled ranks public and counts past wins only for permitted viewers', async () => {
    for (let i = 0; i < 5; i++) game('BLACK');
    database.db.prepare("INSERT INTO ratings (user_id, category, rating, rd, volatility, games, updated_at) VALUES (?, 'caro', 1600, 80, 0.06, 25, ?)").run(DAVE, NOW);
    database.db.prepare("INSERT INTO ratings (user_id, category, rating, rd, volatility, games, updated_at) VALUES (?, 'caro', 1200, 80, 0.06, 25, ?)").run(CAROL, NOW);
    require('../managers/rank-cache').invalidate('caro');
    // Behind the settled Caro leader. Provisional Renju #1 must not give top_1.
    const ranks = ['top_500', 'top_100', 'top_10'];
    const all = ['first_win', 'wins_10', ...ranks];
    expect((await profile()).badges).toEqual(all);
    database.db.prepare('UPDATE users SET hide_history = 1 WHERE id = ?').run(CAROL);
    const other = await profile(DAVE);
    expect(other.streak).toBeNull();
    expect(other.badges).toEqual(ranks);
    expect(other.frameTier).toBe(10);
    const owner = await profile(CAROL);
    expect(owner.streak.best).toBeGreaterThanOrEqual(5);
    expect(owner.badges).toEqual(all);
  });
});

describe('game history list (B202)', () => {
  const DAVE = '99999999-9999-4999-8999-999999999999';
  const ins = () => database.db.prepare(
    `INSERT INTO games (id, room_id, black_player_id, white_player_id, black_player_name, white_player_name, winner, reason, board_size, started_at, ended_at)
     VALUES (?, '#H', ?, ?, ?, ?, ?, 'normal', 15, ?, ?)`);

  beforeAll(() => {
    database.db.prepare(`INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?, 'histdave', 'x', 'histdave', ?)`).run(DAVE, NOW);
    const add = ins();
    // 23 finished games, newest = h22. Dave is black on even i (wins as BLACK), white on odd i.
    for (let i = 0; i < 23; i++) {
      const at = new Date(Date.parse(NOW) + i * 60000).toISOString();
      const daveBlack = i % 2 === 0;
      add.run(`h${i}`, daveBlack ? DAVE : OTHER, daveBlack ? OTHER : DAVE, daveBlack ? 'histdave' : 'bob', daveBlack ? 'bob' : 'histdave', i === 5 ? 'draw' : 'BLACK', at, at);
    }
    // Unfinished game never listed.
    database.db.prepare(
      `INSERT INTO games (id, room_id, black_player_id, white_player_id, black_player_name, white_player_name, board_size, started_at)
       VALUES ('open1', '#H', ?, ?, 'histdave', 'bob', 15, ?)`).run(DAVE, OTHER, NOW);
  });

  it('pages newest-first, 10 per page, without overlap; total counts finished games only', async () => {
    const p1 = (await req('GET', '/api/profile/histdave/games')).json;
    expect(p1.pagination).toEqual({ page: 1, limit: 10, total: 23, totalPages: 3 });
    expect(p1.games.map((g) => g.id)).toEqual(Array.from({ length: 10 }, (_, k) => `h${22 - k}`));
    const p3 = (await req('GET', '/api/profile/histdave/games?page=3')).json;
    expect(p3.games.map((g) => g.id)).toEqual(['h2', 'h1', 'h0']);
    const all = [...p1.games, ...(await req('GET', '/api/profile/histdave/games?page=2')).json.games, ...p3.games].map((g) => g.id);
    expect(new Set(all).size).toBe(23);
    expect((await req('GET', '/api/profile/histdave/games?page=99')).json.games).toEqual([]);
    expect((await req('GET', '/api/profile/histdave/games?page=-4')).json.pagination.page).toBe(1);
  });

  it('result and opponent are from the profile owner’s point of view', async () => {
    const byId = Object.fromEntries((await req('GET', '/api/profile/histdave/games?page=3')).json.games.map((g) => [g.id, g]));
    expect(byId.h0).toMatchObject({ opponent: 'bob', result: 'win' });   // dave black, BLACK won
    expect(byId.h1).toMatchObject({ opponent: 'bob', result: 'loss' });  // dave white, BLACK won
    const p = (await req('GET', '/api/profile/histdave/games?page=2')).json.games.find((g) => g.id === 'h5');
    expect(p.result).toBe('draw');
  });

  it('#484 one record per account; guests group by name; rows sum to the stats', async () => {
    const add = ins();
    const later = new Date(Date.parse(NOW) + 3600000).toISOString();
    add.run('h2h1', DAVE, null, 'histdave', 'GuestA', 'BLACK', later, later);   // win
    add.run('h2h2', null, DAVE, 'GuestA', 'histdave', 'BLACK', later, later);   // loss
    add.run('h2h3', DAVE, null, 'histdave', 'GuestB', 'draw', later, later);
    try {
      const prof = (await req('GET', '/api/profile/histdave')).json;
      expect(prof.opponentTotal).toBe(3);
      expect(prof.opponents.map((o) => [o.username, o.games])).toEqual([['bob', 23], [null, 2], [null, 1]]);
      expect(prof.opponents[1]).toMatchObject({ name: 'GuestA', wins: 1, losses: 1, draws: 0 });
      const sum = (k) => prof.opponents.reduce((n, o) => n + o[k], 0);
      expect([sum('games'), sum('wins'), sum('draws')]).toEqual([prof.stats.games, prof.stats.wins, prof.stats.draws]);
      expect((await req('GET', '/api/profile/histdave/opponents')).json.opponents).toEqual(prof.opponents);

      const vsGuest = (await req('GET', '/api/profile/histdave/games?guest=GuestA')).json;
      expect(vsGuest.games.map((g) => g.id).sort()).toEqual(['h2h1', 'h2h2']);
      expect(vsGuest.pagination.total).toBe(2);
      const vsBob = (await req('GET', '/api/profile/histdave/games?vs=bob&page=3')).json;
      expect(vsBob.pagination.total).toBe(23);
      expect(vsBob.games.map((g) => g.id)).toEqual(['h2', 'h1', 'h0']);
      expect((await req('GET', '/api/profile/histdave/games?vs=nobody')).status).toBe(404);
    } finally {
      database.db.prepare("DELETE FROM games WHERE id IN ('h2h1','h2h2','h2h3')").run();
    }
  });

  it('per-day head-to-head scores: groups by day newest-first, sums match opponent, honours tz and guest', async () => {
    const add = ins();
    const ids = ['d1', 'd2', 'd3', 'd4', 'dg1'];
    // Three games vs bob across two UTC days, with d3 at 18:00Z (shifts to next day at tz=420 / UTC+7)
    add.run('d1', DAVE, OTHER, 'histdave', 'bob', 'BLACK', '2026-11-01T10:00:00.000Z', '2026-11-01T10:00:00.000Z'); // win
    add.run('d2', OTHER, DAVE, 'bob', 'histdave', 'BLACK', '2026-11-01T12:00:00.000Z', '2026-11-01T12:00:00.000Z'); // loss
    add.run('d3', DAVE, OTHER, 'histdave', 'bob', 'draw',  '2026-11-02T18:00:00.000Z', '2026-11-02T18:00:00.000Z'); // draw
    add.run('d4', DAVE, OTHER, 'histdave', 'bob', 'BLACK', '2026-11-02T09:00:00.000Z', '2026-11-02T09:00:00.000Z'); // win
    add.run('dg1', DAVE, null, 'histdave', 'GuestDay', 'BLACK', '2026-11-05T08:00:00.000Z', '2026-11-05T08:00:00.000Z');
    try {
      const utcDays = (await req('GET', '/api/profile/histdave/opponents/days?vs=bob')).json;
      expect(utcDays.days.slice(0, 2)).toEqual([
        { day: '2026-11-02', games: 2, wins: 1, losses: 0, draws: 1 },
        { day: '2026-11-01', games: 2, wins: 1, losses: 1, draws: 0 },
      ]);
      // Sum across all days equals the opponent's overall record
      const prof = (await req('GET', '/api/profile/histdave')).json;
      const bobOpp = prof.opponents.find((o) => o.username === 'bob');
      const sum = (k) => utcDays.days.reduce((n, d) => n + d[k], 0);
      expect([sum('games'), sum('wins'), sum('losses'), sum('draws')])
        .toEqual([bobOpp.games, bobOpp.wins, bobOpp.losses, bobOpp.draws]);

      // tz=+420 (UTC+7): 2026-11-02T18:00Z becomes 2026-11-03 01:00 local
      const vnDays = (await req('GET', '/api/profile/histdave/opponents/days?vs=bob&tz=420')).json;
      expect(vnDays.days.slice(0, 2)).toEqual([
        { day: '2026-11-03', games: 1, wins: 0, losses: 0, draws: 1 },
        { day: '2026-11-02', games: 1, wins: 1, losses: 0, draws: 0 },
      ]);

      // Filtering /games by day (+ tz) returns only that day's games
      const gUtc = (await req('GET', '/api/profile/histdave/games?vs=bob&day=2026-11-02')).json;
      expect(gUtc.games.map((g) => g.id)).toEqual(['d3', 'd4']);
      expect(gUtc.pagination.total).toBe(2);
      const gVn = (await req('GET', '/api/profile/histdave/games?vs=bob&day=2026-11-03&tz=420')).json;
      expect(gVn.games.map((g) => g.id)).toEqual(['d3']);

      // Guest opponent days + games
      const gGuest = (await req('GET', '/api/profile/histdave/opponents/days?guest=GuestDay')).json;
      expect(gGuest.days).toEqual([{ day: '2026-11-05', games: 1, wins: 1, losses: 0, draws: 0 }]);

      // Validation errors
      expect((await req('GET', '/api/profile/histdave/opponents/days')).status).toBe(400);
      expect((await req('GET', '/api/profile/histdave/opponents/days?vs=nobody')).status).toBe(404);
      expect((await req('GET', '/api/profile/histdave/games?vs=bob&day=not-a-day')).status).toBe(400);
    } finally {
      database.db.prepare(`DELETE FROM games WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
    }
  });

  it('hide_history: others get 403 HISTORY_HIDDEN, the owner still reads; unknown user 404', async () => {
    database.db.prepare('UPDATE users SET hide_history = 1 WHERE id = ?').run(DAVE);
    const other = await req('GET', '/api/profile/histdave/games', { cookie: OTHER });
    expect([other.status, other.json.code]).toEqual([403, 'HISTORY_HIDDEN']);
    expect((await req('GET', '/api/profile/histdave/games')).status).toBe(403);
    for (const q of ['opponents', 'opponents/days?vs=bob', 'opponents/days?guest=x', 'games?vs=bob', 'games?vs=bob&day=2026-10-01', 'games?guest=x']) {
      expect((await req('GET', '/api/profile/histdave/' + q, { cookie: OTHER })).status).toBe(403);
    }
    expect((await req('GET', '/api/profile/histdave/games', { cookie: DAVE })).status).toBe(200);
    expect((await req('GET', '/api/profile/histdave/opponents/days?vs=bob', { cookie: DAVE })).status).toBe(200);
    database.db.prepare('UPDATE users SET hide_history = 0 WHERE id = ?').run(DAVE);
    expect((await req('GET', '/api/profile/nobody/games')).json.code).toBe('PROFILE_NOT_FOUND');
  });
});

describe('puzzle record on the profile (#203 7b)', () => {
  const PZ = '66666666-6666-4666-8666-666666666666';
  const ins = (n, level, status) => database.db.prepare(
    `INSERT INTO puzzles (id, author_id, title, prompt, rule, board_size, stones, to_move, mode, answers, level, status, position_hash, created_at, updated_at)
     VALUES (?, ?, 't', '', 'freestyle', 15, '[]', 'BLACK', 'sequence', '[]', ?, ?, ?, ?, ?)`).run(n, OTHER, level, status, n, NOW, NOW);
  const solve = (id, solvedAt) => database.db.prepare('INSERT INTO puzzle_progress (user_id, puzzle_id, attempts, solved_at) VALUES (?, ?, 1, ?)').run(PZ, id, solvedAt);

  beforeAll(() => {
    database.db.prepare("INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?, 'pzuser', 'x', 'pzuser', ?)").run(PZ, NOW);
  });

  it('no puzzles: zeroed record, no level', async () => {
    const p = (await req('GET', '/api/profile/pzuser')).json.puzzles;
    expect(p).toEqual({ solved: 0, level: null, byLevel: { easy: 0, medium: 0, hard: 0, expert: 0 }, threshold: 10 });
  });

  it('counts only solved + approved puzzles; level = highest level with >= 10 of that level (boundary 9 vs 10)', async () => {
    for (let i = 0; i < 10; i++) { ins('e' + i, 'easy', 'approved'); solve('e' + i, NOW); }
    for (let i = 0; i < 9; i++) { ins('h' + i, 'hard', 'approved'); solve('h' + i, NOW); }
    ins('x0', 'expert', 'approved'); solve('x0', NOW);          // 1 expert: below threshold
    ins('p0', 'easy', 'pending'); solve('p0', NOW);             // not approved → ignored
    ins('u0', 'easy', 'approved'); solve('u0', null);           // attempted, never solved → ignored
    let p = (await req('GET', '/api/profile/pzuser')).json.puzzles;
    expect(p.solved).toBe(20);
    expect(p.byLevel).toEqual({ easy: 10, medium: 0, hard: 9, expert: 1 });
    expect(p.level).toBe('easy');
    ins('h9', 'hard', 'approved'); solve('h9', NOW);            // 10th hard → level rises
    p = (await req('GET', '/api/profile/pzuser')).json.puzzles;
    expect([p.level, p.byLevel.hard]).toEqual(['hard', 10]);
  });

  it('is public (guests see it) and independent of hide_history', async () => {
    database.db.prepare('UPDATE users SET hide_history = 1 WHERE id = ?').run(PZ);
    const p = (await req('GET', '/api/profile/pzuser', { cookie: OTHER })).json;
    expect(p.stats).toBeNull();
    expect(p.puzzles.solved).toBeGreaterThan(0);
  });
});
