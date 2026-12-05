'use strict';

/**
 * seo-public-pages.test.js — #546: server-rendered meta for /replay, /u, /puzzle, /tournament.html,
 * the /og/<kind>/<key>.png card route and the dynamic sitemap. Real SQL on an in-memory DB.
 */

const os = require('os');
const fs = require('fs');
const path = require('path');

process.env.OG_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const express = require('express');
const http = require('http');
const { JSDOM } = require('jsdom');
const { db } = require('../db/connection');
require('../db/database');
const { encodeMoves } = require('../db/moves-codec');
const {
  escapeHtml, jsonLdText, injectHead, seoPage, metaFor, cardVersion, OPEN, CLOSE,
} = require('../seo/page-meta');
const { ogImageRouter, cardSvg, cardLines, fitRows, measure } = require('../seo/og-image');
const { sitemapEntities } = require('../seo/sitemap-entities');
const { seoRouter, SITE_ORIGIN } = require('../middleware/seo');

const clientPath = path.join(__dirname, '..', '..', 'client');
const NOW = '2026-12-05T03:00:00.000Z';
const XSS = '"><script>alert(1)</script>';
const U = { ana: 'u-ana', hid: 'u-hid', new: 'u-new', xss: 'u-xss' };

function seed() {
  db.pragma('foreign_keys = OFF');
  const user = db.prepare(`INSERT INTO users (id, username, password_hash, display_name, created_at, hide_history)
    VALUES (?, ?, 'x', ?, ?, ?)`);
  user.run(U.ana, 'ana', 'Ana Nguyễn', NOW, 0);
  user.run(U.hid, 'hidden', 'Hidden One', NOW, 1);
  user.run(U.new, 'newbie', 'Newbie', NOW, 0);
  user.run(U.xss, 'xss', XSS, NOW, 0);
  const rating = db.prepare(`INSERT INTO ratings (user_id, category, rating, rd, volatility, games, updated_at)
    VALUES (?, ?, ?, 60, 0.06, ?, ?)`);
  rating.run(U.ana, 'freestyle', 1712.4, 30, NOW);
  rating.run(U.ana, 'caro', 1500, 2, NOW);
  rating.run(U.hid, 'freestyle', 1600, 12, NOW);
  rating.run(U.xss, 'freestyle', 1500, 1, NOW);
  rating.run(U.new, 'freestyle', 1500, 0, NOW); // a ratings row without games is not "rated"

  const game = db.prepare(`INSERT INTO games (id, room_id, black_player_id, white_player_id, black_player_name,
    white_player_name, winner, reason, board_size, moves, started_at, ended_at) VALUES (?, 'r', ?, ?, ?, ?, ?, ?, 15, ?, ?, ?)`);
  const mv = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ x: i, y: 0, color: i % 2 ? 'WHITE' : 'BLACK' })));
  game.run('g1', U.ana, U.hid, 'Ana Nguyễn', 'Hidden One', 'BLACK', 'normal', mv(9), NOW, NOW);
  game.run('g-legacy', U.ana, U.hid, 'Ana Nguyễn', 'Hidden One', U.hid, 'timeout', mv(4), NOW, NOW); // winner = raw id
  game.run('g-xss', U.xss, null, XSS, 'Guest', 'draw', 'normal', '[]', NOW, NOW);
  game.run('g-bin', U.ana, U.hid, 'Ana Nguyễn', 'Hidden One', 'WHITE', 'resign', null, NOW, NOW);
  db.prepare('INSERT INTO game_moves (game_id, data) VALUES (?, ?)')
    .run('g-bin', encodeMoves(Array.from({ length: 6 }, (_, i) => ({ x: i, y: 1, color: i % 2 ? 'WHITE' : 'BLACK', timestamp: 1 }))));

  const tour = db.prepare(`INSERT INTO tournaments (id, name, format, organizer_name, rule_set, status, created_at, started_at, club_id)
    VALUES (?, ?, 'swiss', 'Org', '{}', ?, ?, ?, ?)`);
  tour.run('t-open', 'Cúp Mùa Đông', 'active', NOW, NOW, null);
  tour.run('t-draft', 'Draft Cup', 'draft', NOW, null, null);
  tour.run('t-club', 'Club Cup', 'active', NOW, NOW, 'club-1');
  const tp = db.prepare(`INSERT INTO tournament_players (entry_id, tournament_id, display_name, registered_at) VALUES (?, ?, ?, ?)`);
  tp.run('e1', 't-open', 'A', NOW); tp.run('e2', 't-open', 'B', NOW);
  db.prepare(`INSERT INTO tournament_players (entry_id, tournament_id, display_name, registered_at, withdrawn) VALUES ('e3', 't-open', 'Gone', ?, 1)`).run(NOW); // withdrawn: not counted
  db.prepare(`INSERT INTO tournament_games (id, tournament_id, pairing_id, game_index, black_player_name, white_player_name,
    winner, reason, board_size, moves, started_at, ended_at) VALUES ('tg1', 't-open', 'p1', 0, 'Bình', 'Chi', 'WHITE', 'timeout', 15, ?, ?, ?)`)
    .run(mv(21), NOW, NOW);

  const cols = db.prepare('PRAGMA table_info(puzzles)').all().map((c) => c.name);
  const pz = (id, number, title, status) => {
    const row = {
      id, number, author_id: U.ana, title, prompt: 'Đen đi, thắng trong 3 nước', rule: 'freestyle', board_size: 15,
      stones: '[]', layout: '{}', to_move: 'BLACK', mode: 'sequence', answers: '[]', level: 'easy', status,
      position_hash: id, review_note: '', created_at: NOW, updated_at: NOW,
    };
    const keys = Object.keys(row).filter((k) => cols.includes(k));
    db.prepare(`INSERT INTO puzzles (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map((k) => row[k]));
  };
  pz('pz-ok', 7, 'Mở đầu nhanh', 'approved');
  pz('pz-pending', 8, 'Secret answer', 'pending');
  db.pragma('foreign_keys = ON');
}

let server; let base;
function get(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(base + urlPath, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks), body: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

beforeAll(async () => {
  seed();
  const app = express();
  app.use(seoRouter({ entities: sitemapEntities }));
  app.use('/og', ogImageRouter());
  const page = (file) => path.join(clientPath, file);
  app.get('/tournament.html', seoPage(page('tournament.html'), 'tournament', (r) => ({ id: String(r.query.id || '') })));
  app.get('/puzzle/:id', seoPage(page('puzzle.html'), 'puzzle', (r) => ({ id: r.params.id })));
  app.get('/replay/:id', seoPage(page('replay.html'), 'replay', (r) => ({ id: r.params.id, source: r.query.source === 'tournament' ? 'tournament' : undefined })));
  app.get('/u/:username', seoPage(page('profile.html'), 'profile', (r) => ({ username: r.params.username })));
  server = await new Promise((res) => { const s = http.createServer(app).listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const head = (html) => new JSDOM(html).window.document.head;
const meta = (h, sel) => h.querySelector(sel)?.getAttribute('content');
const robots = (h) => meta(h, 'meta[name="robots"]');

describe('escaping', () => {
  test('escapeHtml covers attribute + text breakouts', () => {
    expect(escapeHtml(XSS)).toBe('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml("a'b&c")).toBe('a&#39;b&amp;c');
    expect(escapeHtml(null)).toBe('');
  });
  test('jsonLdText cannot close the script element', () => {
    const t = jsonLdText({ name: '</script><script>x()</script>' });
    expect(t).not.toMatch(/<\/script/i);
    expect(JSON.parse(t).name).toBe('</script><script>x()</script>');
  });
});

describe('templates', () => {
  test.each(['replay.html', 'profile.html', 'puzzle.html', 'tournament.html'])('%s has one marked seo block', (f) => {
    const html = fs.readFileSync(path.join(clientPath, f), 'utf8');
    expect(html.split(OPEN).length).toBe(2);
    expect(html.split(CLOSE).length).toBe(2);
    expect(html.indexOf(OPEN)).toBeLessThan(html.indexOf(CLOSE));
    expect(html.indexOf(CLOSE)).toBeLessThan(html.indexOf('</head>'));
  });
  test('injectHead leaves everything outside the block byte-identical (keeps ?v= hashes)', () => {
    const html = fs.readFileSync(path.join(clientPath, 'replay.html'), 'utf8');
    const out = injectHead(html, '<title>X</title>');
    expect(out.slice(0, out.indexOf(OPEN))).toBe(html.slice(0, html.indexOf(OPEN)));
    expect(out.slice(out.indexOf(CLOSE))).toBe(html.slice(html.indexOf(CLOSE)));
  });
  test('unmarked html is served unchanged', () => {
    expect(injectHead('<head><title>a</title></head>', '<title>b</title>')).toBe('<head><title>a</title></head>');
  });
});

describe('replay pages', () => {
  test('casual replay: names, result, move count, noindex, canonical, OG image', async () => {
    const r = await get('/replay/g1');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/html/);
    const h = head(r.body);
    expect(h.querySelector('title').textContent).toBe('Play3CR — Ana Nguyễn vs Hidden One');
    expect(meta(h, 'meta[name="description"]')).toMatch(/Ana Nguyễn thắng.*9 nước/);
    expect(robots(h)).toBe('noindex, follow');
    expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/replay/g1`);
    expect(meta(h, 'meta[property="og:url"]')).toBe(`${SITE_ORIGIN}/replay/g1`);
    expect(meta(h, 'meta[property="og:image"]')).toMatch(new RegExp(`^${SITE_ORIGIN}/og/replay/g1\\.png\\?v=[0-9a-f]{10}$`));
    expect(h.querySelectorAll('title').length).toBe(1);
    expect(h.querySelectorAll('meta[name="description"]').length).toBe(1);
    expect(r.body).toMatch(/css\/main\.css\?v=[0-9a-f]{8}/);
  });
  test('legacy winner stored as a player id resolves to the seat', () => {
    expect(metaFor('replay', { id: 'g-legacy' }).description).toMatch(/Hidden One thắng \(hết giờ\)/);
  });
  test('moves only in the binary side table are counted', () => {
    expect(metaFor('replay', { id: 'g-bin' }).description).toMatch(/6 nước/);
  });
  test('tournament replay reads tournament_games and keeps ?source in canonical + image', async () => {
    const h = head((await get('/replay/tg1?source=tournament')).body);
    expect(h.querySelector('title').textContent).toBe('Play3CR — Bình vs Chi');
    expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/replay/tg1?source=tournament`);
    expect(meta(h, 'meta[property="og:image"]')).toMatch(/\/og\/replay\/tg1\.png\?v=[0-9a-f]{10}&src=t$/);
    // Same id without the source looks in `games`: not found → generic + noindex.
    const g = head((await get('/replay/tg1')).body);
    expect(g.querySelector('title').textContent).toBe('Play3CR — Xem lại ván');
  });
  test('hostile player name is escaped in every tag', async () => {
    const r = await get('/replay/g-xss');
    expect(r.body).not.toContain('<script>alert(1)</script>');
    const h = head(r.body);
    expect(h.querySelector('title').textContent).toBe(`Play3CR — ${XSS} vs Guest`);
    expect(meta(h, 'meta[property="og:title"]')).toBe(`Play3CR — ${XSS} vs Guest`);
    expect(h.querySelectorAll('script').length).toBe(head(fs.readFileSync(path.join(clientPath, 'replay.html'), 'utf8')).querySelectorAll('script').length);
  });
  test('unknown id → generic block + noindex, still 200', async () => {
    const r = await get('/replay/nope');
    expect(r.status).toBe(200);
    const h = head(r.body);
    expect(h.querySelector('title').textContent).toBe('Play3CR — Xem lại ván');
    expect(robots(h)).toBe('noindex, follow');
    expect(h.querySelector('link[rel="canonical"]')).toBeNull();
  });
});

describe('profile pages (Q2: index only with rated games and history shown)', () => {
  test.each([
    ['ana', null, 'Ana Nguyễn', /Elo 1712 \(Tự do\), 32 ván xếp hạng/],
    ['ANA', null, 'Ana Nguyễn', /Elo 1712/], // username lookup is case-insensitive
    ['hidden', 'noindex, follow', 'Hidden One', /Elo 1600/],
    ['newbie', 'noindex, follow', 'Newbie', /^Hồ sơ người chơi Caro Newbie trên Play3CR\.$/],
  ])('/u/%s → robots %s', async (name, rb, display, desc) => {
    const h = head((await get(`/u/${name}`)).body);
    expect(robots(h) ?? null).toBe(rb);
    expect(h.querySelector('title').textContent).toBe(`Play3CR — ${display}`);
    expect(meta(h, 'meta[name="description"]')).toMatch(desc);
    expect(meta(h, 'meta[property="og:type"]')).toBe('profile');
  });
  test('canonical uses the stored username; JSON-LD only for indexable profiles', async () => {
    const h = head((await get('/u/ANA')).body);
    expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/u/ana`);
    const ld = JSON.parse(h.querySelector('script[type="application/ld+json"]').textContent);
    expect(ld['@type']).toBe('ProfilePage');
    expect(ld.mainEntity).toEqual({ '@type': 'Person', name: 'Ana Nguyễn', alternateName: 'ana', url: `${SITE_ORIGIN}/u/ana` });
    const hid = head((await get('/u/hidden')).body);
    expect(hid.querySelector('script[type="application/ld+json"]')).toBeNull();
  });
  test('unknown user → generic + noindex', async () => {
    const h = head((await get('/u/ghost')).body);
    expect(h.querySelector('title').textContent).toBe('Play3CR — Hồ sơ');
    expect(robots(h)).toBe('noindex, follow');
  });
});

describe('puzzle pages', () => {
  test('approved puzzle by id and by #number: same canonical, indexable', async () => {
    for (const key of ['pz-ok', '7']) {
      const h = head((await get(`/puzzle/${key}`)).body);
      expect(h.querySelector('title').textContent).toBe('Play3CR — Mở đầu nhanh #7');
      expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/puzzle/pz-ok`);
      expect(robots(h)).toBeUndefined();
    }
  });
  test('pending puzzle stays generic (title not leaked) + noindex', async () => {
    const r = await get('/puzzle/pz-pending');
    expect(r.body).not.toContain('Secret answer');
    expect(robots(head(r.body))).toBe('noindex, follow');
  });
});

describe('tournament pages (#547: indexable, page renders logged-out)', () => {
  test('open tournament: specific preview, indexable, Event JSON-LD', async () => {
    const h = head((await get('/tournament.html?id=t-open')).body);
    expect(h.querySelector('title').textContent).toBe('Play3CR — Cúp Mùa Đông');
    expect(meta(h, 'meta[name="description"]')).toMatch(/Hệ Thụy Sĩ, 2 người chơi, đang diễn ra/); // withdrawn e3 not counted
    expect(robots(h)).toBeUndefined();
    expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/tournament.html?id=t-open`);
    expect(meta(h, 'meta[property="og:image"]')).toMatch(/\/og\/tournament\/t-open\.png\?v=/);
    const ld = JSON.parse(h.querySelector('script[type="application/ld+json"]').textContent);
    expect(ld).toMatchObject({
      '@type': 'Event', name: 'Cúp Mùa Đông', url: `${SITE_ORIGIN}/tournament.html?id=t-open`, startDate: NOW,
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
      location: { '@type': 'VirtualLocation' }, organizer: { '@type': 'Person', name: 'Org' },
    });
  });
  test.each(['t-draft', 't-club', 'nope', ''])('%s → generic + noindex, name not leaked', async (id) => {
    const r = await get(`/tournament.html?id=${id}`);
    expect(r.status).toBe(200);
    expect(r.body).not.toMatch(/Draft Cup|Club Cup/);
    expect(robots(head(r.body))).toBe('noindex, follow');
  });
});

describe('/og/<kind>/<key>.png', () => {
  const isPng = (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  test.each([
    ['replay/g1.png', 'replay', { id: 'g1' }],
    ['replay/tg1.png?src=t', 'replay', { id: 'tg1', source: 'tournament' }],
    ['profile/ana.png', 'profile', { username: 'ana' }],
    ['puzzle/pz-ok.png', 'puzzle', { id: 'pz-ok' }],
    ['tournament/t-open.png', 'tournament', { id: 't-open' }],
  ])('%s → 1200×630 PNG; exact ?v= is immutable', async (p, kind, params) => {
    const v = new URL(metaFor(kind, params).image).searchParams.get('v');
    const r = await get(`/og/${p}${p.includes('?') ? '&' : '?'}v=${v}`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(isPng(r.raw)).toBe(true);
    expect([r.raw.readUInt32BE(16), r.raw.readUInt32BE(20)]).toEqual([1200, 630]);
    const stale = await get(`/og/${p}${p.includes('?') ? '&' : '?'}v=old`);
    expect(stale.headers['cache-control']).toBe('public, max-age=300');
  });
  test('second request is a disk-cache hit', async () => {
    const before = fs.readdirSync(process.env.OG_CACHE_DIR).filter((n) => n.startsWith('profile-')).length;
    await get('/og/profile/ana.png');
    expect(fs.readdirSync(process.env.OG_CACHE_DIR).filter((n) => n.startsWith('profile-')).length).toBe(before);
    expect(before).toBe(1);
  });
  test.each([
    'replay/nope.png', 'replay/tg1.png', 'puzzle/pz-pending.png', 'tournament/t-club.png', 'tournament/t-draft.png',
    'profile/ghost.png', 'room/x.png', 'replay/g1.jpg', `replay/${'a'.repeat(65)}.png`,
  ])('%s → 404, nothing rendered', async (p) => {
    const r = await get(`/og/${p}`);
    expect(r.status).toBe(404);
  });
  test('card SVG escapes user text', () => {
    const svg = cardSvg({ kind: 'profile', username: 'xss', name: XSS, rating: 1500, category: 'Tự do', ratedGames: 1 });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
  test('fitRows: fits as-is, shrinks, then truncates keeping the winner mark', async () => {
    const fake = async (t, size) => [...t].length * size; // 1 em per char
    const rows = [
      { base: 'abcd', suffix: '', size: 10, min: 5, avail: 100, weight: 400 },
      { base: 'abcdefghij', suffix: '', size: 20, min: 5, avail: 100, weight: 400 },
      { base: 'abcdefghijklmnopqrst', suffix: ' ✓', size: 20, min: 10, avail: 100, weight: 700 },
    ];
    await fitRows(rows, fake);
    expect(rows.map((r) => [r.text, r.size])).toEqual([['abcd', 10], ['abcdefghij', 10], ['abcdefg… ✓', 10]]);
    for (const r of rows) expect(await fake(r.text, r.size)).toBeLessThanOrEqual(r.avail);
  });
  test('fitRows with real text measurement keeps wide-glyph names inside the card', async () => {
    const lines = cardLines({ kind: 'replay', id: 'g', black: 'W'.repeat(40), white: 'Hà Thu', winner: 'BLACK', reason: '', moves: 9, date: '05/12/2026' });
    await fitRows(lines.rows);
    for (const r of lines.rows) expect(await measure(r.text, r.size, r.weight)).toBeLessThanOrEqual(r.avail);
    expect(lines.rows[0].text.endsWith('…  ✓')).toBe(true);
    expect(lines.rows[1].text).toBe('Hà Thu');
  });
  test('card version changes when drawn fields change', () => {
    const c = { kind: 'profile', username: 'a', name: 'A', rating: 1500 };
    expect(cardVersion(c)).not.toBe(cardVersion({ ...c, rating: 1501 }));
  });
});

describe('dynamic sitemap', () => {
  test('lists approved puzzles, indexable profiles, public tournaments; no replays', async () => {
    const xml = (await get('/sitemap.xml')).body;
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual(expect.arrayContaining([
      `${SITE_ORIGIN}/`, `${SITE_ORIGIN}/puzzle/pz-ok`,
      `${SITE_ORIGIN}/u/ana`, `${SITE_ORIGIN}/u/xss`, `${SITE_ORIGIN}/tournament.html?id=t-open`,
    ]));
    for (const bad of ['pz-pending', 't-draft', 't-club', '/u/hidden', '/u/newbie', '/replay/']) {
      expect(xml).not.toContain(bad);
    }
    expect(xml).toMatch(/<lastmod>2026-12-05<\/lastmod>/);
  });
  test('entity query failure still serves the fixed paths', async () => {
    const app = express();
    app.use(seoRouter({ entities: () => { throw new Error('db down'); } }));
    const s = await new Promise((res) => { const x = http.createServer(app).listen(0, '127.0.0.1', () => res(x)); });
    const body = await new Promise((resolve) => http.get(`http://127.0.0.1:${s.address().port}/sitemap.xml`, (r) => {
      let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => resolve(b));
    }));
    await new Promise((r) => s.close(r));
    expect(body).toContain(`<loc>${SITE_ORIGIN}/</loc>`);
  });
});
