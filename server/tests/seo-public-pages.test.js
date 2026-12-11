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
const { clubVisible, renderEntity,
  escapeHtml, jsonLdText, injectHead, seoPage, staticSeoPage, metaFor, loadCard, cardVersion, OPEN, CLOSE, entityTitle, TITLE_MAX, DESC_MAX,
} = require('../seo/page-meta');
const { enPrefix } = require('../seo/lang');
const { STATIC_EN, GENERIC_EN } = require('../seo/meta-en');
const { ogImageRouter, cardSvg, cardLines, fitRows, measure } = require('../seo/og-image');
const { guidesRouter } = require('../seo/guides');
const { GUIDE_PATHS } = require('../seo/guides-content');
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
  app.use(enPrefix());
  app.use(seoRouter({ entities: sitemapEntities }));
  app.use('/og', ogImageRouter());
  app.use(guidesRouter());
  const page = (file) => path.join(clientPath, file);
  for (const [route, file, key] of [['/', 'index.html', 'home'], ['/login.html', 'login.html', 'login'],
    ['/rankings.html', 'rankings.html', 'rankings'], ['/clubs.html', 'clubs.html', 'clubs'],
    ['/puzzles', 'puzzles.html', 'puzzles']]) {
    app.get(route, staticSeoPage(page(file), key));
  }
  app.get('/c/:slug', staticSeoPage(page('club.html'), 'club', undefined, (r) => !clubVisible(r.params.slug)));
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
    expect(h.querySelector('title').textContent).toBe('Ana Nguyễn vs Hidden One — Ván Cờ Caro — Play3CR');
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
    expect(h.querySelector('title').textContent).toBe('Bình vs Chi — Ván Cờ Caro — Play3CR');
    expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/replay/tg1?source=tournament`);
    expect(meta(h, 'meta[property="og:image"]')).toMatch(/\/og\/replay\/tg1\.png\?v=[0-9a-f]{10}&src=t$/);
    // Same id without the source looks in `games`: not found → generic + noindex.
    const g = head((await get('/replay/tg1')).body);
    expect(g.querySelector('title').textContent).toBe('Xem lại ván Cờ Caro — Play3CR');
  });
  test('hostile player name is escaped in every tag', async () => {
    const r = await get('/replay/g-xss');
    expect(r.body).not.toContain('<script>alert(1)</script>');
    const h = head(r.body);
    expect(h.querySelector('title').textContent).toBe(`${XSS} vs Guest — Ván Cờ Caro — Play3CR`);
    expect(meta(h, 'meta[property="og:title"]')).toBe(`${XSS} vs Guest — Ván Cờ Caro — Play3CR`);
    expect(h.querySelectorAll('script').length).toBe(head(fs.readFileSync(path.join(clientPath, 'replay.html'), 'utf8')).querySelectorAll('script').length);
  });
  test('unknown id → generic block + noindex, 404', async () => {
    const r = await get('/replay/nope');
    expect(r.status).toBe(404);
    const h = head(r.body);
    expect(h.querySelector('title').textContent).toBe('Xem lại ván Cờ Caro — Play3CR');
    expect(robots(h)).toBe('noindex, follow');
    expect(h.querySelector('link[rel="canonical"]')).toBeNull();
  });
});

describe('profile pages (Q2: index only with rated games and history shown)', () => {
  test.each([
    ['ana', null, 'Ana Nguyễn', /Elo 1712 \(Tự do\), 32 ván xếp hạng/],
    ['ANA', null, 'Ana Nguyễn', /Elo 1712/], // username lookup is case-insensitive
    ['hidden', 'noindex, follow', 'Hidden One', /Elo 1600/],
    ['newbie', 'noindex, follow', 'Newbie', /^Hồ sơ kỳ thủ cờ caro Newbie trên Play3CR\.$/],
  ])('/u/%s → robots %s', async (name, rb, display, desc) => {
    const h = head((await get(`/u/${name}`)).body);
    expect(robots(h) ?? null).toBe(rb);
    expect(h.querySelector('title').textContent).toBe(`${display} — Kỳ thủ Cờ Caro — Play3CR`);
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
  test('unknown user → generic + noindex, 404', async () => {
    const r = await get('/u/ghost');
    expect(r.status).toBe(404);
    const h = head(r.body);
    expect(h.querySelector('title').textContent).toBe('Hồ sơ kỳ thủ Cờ Caro — Play3CR');
    expect(h.querySelectorAll('meta[name="robots"]')).toHaveLength(1);
    expect(robots(h)).toBe('noindex, follow');
  });
});

describe('puzzle pages', () => {
  test('approved puzzle by id and by #number: same canonical, indexable', async () => {
    for (const key of ['pz-ok', '7']) {
      const h = head((await get(`/puzzle/${key}`)).body);
      expect(h.querySelector('title').textContent).toBe('Mở đầu nhanh #7 — Puzzle Cờ Caro — Play3CR');
      expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${SITE_ORIGIN}/puzzle/pz-ok`);
      expect(robots(h)).toBeUndefined();
    }
  });
  test('pending puzzle stays generic (title not leaked) + noindex', async () => {
    const r = await get('/puzzle/pz-pending');
    expect(r.status).toBe(404); // as the logged-out API
    expect(r.body).not.toContain('Secret answer');
    expect(robots(head(r.body))).toBe('noindex, follow');
  });
});

describe('tournament pages (#547: indexable, page renders logged-out)', () => {
  test('open tournament: specific preview, indexable, Event JSON-LD', async () => {
    const h = head((await get('/tournament.html?id=t-open')).body);
    expect(h.querySelector('title').textContent).toBe('Cúp Mùa Đông — Giải đấu Cờ Caro — Play3CR');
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
    expect(ld.image).toBe(meta(h, 'meta[property="og:image"]'));
    expect(meta(h, 'meta[property="og:locale:alternate"]')).toBe('en_US');
  });
  test.each([['t-draft', 404], ['t-club', 404], ['nope', 404], ['', 200]])('%s → %i, generic + noindex, name not leaked', async (id, status) => {
    const r = await get(`/tournament.html?id=${id}`);
    expect(r.status).toBe(status);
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
  test('#615: the en card has its own URL, version and cache file; the vi URL is unchanged', async () => {
    const vi = new URL(metaFor('profile', { username: 'ana' }).image);
    const en = new URL(metaFor('profile', { username: 'ana' }, 'en').image);
    expect(vi.searchParams.get('lang')).toBeNull();
    expect(en.searchParams.get('lang')).toBe('en');
    expect(en.searchParams.get('v')).not.toBe(vi.searchParams.get('v'));
    const [a, b] = [await get(vi.pathname + vi.search), await get(en.pathname + en.search)];
    expect(b.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(isPng(b.raw)).toBe(true);
    expect(b.raw.equals(a.raw)).toBe(false);
  });
  test.each([
    ['profile', { username: 'ana' }, 'PLAYER', /30|rated games/],
    ['replay', { id: 'g1' }, 'GAME', /won.*9 moves, Dec 5, 2026/],
    ['replay', { id: 'tg1', source: 'tournament' }, 'TOURNAMENT GAME', /Chi won on time/],
    ['puzzle', { id: 'pz-ok' }, 'PUZZLE', /Freestyle rules, 15×15 board/],
    ['tournament', { id: 't-open' }, 'TOURNAMENT', /Swiss system, 2 players/],
  ])('#615: en %s card carries English labels only', (kind, params, label, row) => {
    const lines = cardLines(loadCard(kind, params), 'en');
    expect(lines.label).toBe(label);
    const text = lines.rows.map((r) => r.base || r.text).join(' | ');
    expect(text).toMatch(row);
    expect(text).not.toMatch(/ván|nước|người chơi|Luật|bàn|bắt đầu|thắng/);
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

// #548: keyword first, brand last, within Google's display budget.
describe('keyword titles and descriptions (#548)', () => {
  const PUBLIC_TEMPLATES = ['index', 'login', 'rankings', 'puzzles', 'clubs', 'club', 'puzzle', 'replay', 'profile', 'tournament'];
  test.each(PUBLIC_TEMPLATES)('client/%s.html: keyword-led vi title ≤ 60, description ≤ 160, og:title matches', (name) => {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'client', `${name}.html`), 'utf8');
    const h = new JSDOM(html).window.document;
    const title = h.querySelector('title').textContent;
    expect(title).toMatch(/Cờ Caro.* — Play3CR$/);
    expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(meta(h, 'meta[property="og:title"]')).toBe(title);
    const desc = meta(h, 'meta[name="description"]');
    expect(desc).toMatch(/cờ caro/);
    expect(desc.length).toBeLessThanOrEqual(DESC_MAX);
    expect(meta(h, 'meta[property="og:description"]')).toBe(desc);
  });
  test('entity title keeps the suffix and caps a long name to fit 60 chars', () => {
    const long = 'Đ'.repeat(80);
    for (const kind of ['replay', 'profile', 'puzzle', 'tournament']) {
      const tt = entityTitle(kind, long);
      expect(tt.length).toBe(TITLE_MAX);
      expect(tt).toMatch(/…( — [^—]+)? — Play3CR$/);
      expect(tt).toMatch(/Cờ Caro — Play3CR$/);
    }
    expect(entityTitle('puzzle', 'Mở đầu #7')).toBe('Mở đầu #7 — Puzzle Cờ Caro — Play3CR');
  });
  test('entity descriptions stay ≤ 160 chars with long names and prompts', () => {
    for (const [kind, p] of [['replay', { id: 'g-legacy' }], ['profile', { username: 'ana' }], ['puzzle', { id: 'pz-ok' }], ['tournament', { id: 't-open' }]]) {
      const m = metaFor(kind, p);
      expect(m).not.toBeNull();
      expect(m.description.length).toBeLessThanOrEqual(DESC_MAX);
      expect(m.description).toMatch(/cờ caro/);
      expect(m.title.length).toBeLessThanOrEqual(TITLE_MAX);
    }
  });
});

// #548 phase B (features/seo-i18n): every page also under /en/…, hreflang vi/en/x-default.
describe('English URLs (/en/…)', () => {
  const alts = (h) => [...h.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')]);
  const canon = (h) => h.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;
  const htmlLang = (body) => /<html[^>]*\slang="([^"]+)"/.exec(body)[1];
  const set = (p) => [['vi', SITE_ORIGIN + p], ['en', SITE_ORIGIN + '/en' + p], ['x-default', SITE_ORIGIN + p]];

  test('enPrefix strips only a whole /en segment and keeps the query', () => {
    const run = (url) => { const req = { url }; enPrefix()(req, { locals: {} }, () => {}); return [req.url, req.lang]; };
    expect(run('/en/u/ana?x=1')).toEqual(['/u/ana?x=1', 'en']);
    expect(run('/en')).toEqual(['/', 'en']);
    expect(run('/en?x=1')).toEqual(['/?x=1', 'en']);
    expect(run('/en/')).toEqual(['/', 'en']);
    expect(run('/english')).toEqual(['/english', 'vi']);
    expect(run('/u/en')).toEqual(['/u/en', 'vi']);
  });

  test('indexable profile: en title, own canonical, full hreflang set on both versions, en_US locale', async () => {
    const en = await get('/en/u/ana');
    const h = head(en.body);
    expect(htmlLang(en.body)).toBe('en');
    expect(h.querySelector('title').textContent).toBe('Ana Nguyễn — Gomoku Player — Play3CR');
    expect(meta(h, 'meta[name="description"]')).toMatch(/^Gomoku player profile of Ana Nguyễn on Play3CR: Elo 1712 \(Freestyle\), 32 rated games\.$/);
    expect(canon(h)).toBe(`${SITE_ORIGIN}/en/u/ana`);
    expect(meta(h, 'meta[property="og:url"]')).toBe(`${SITE_ORIGIN}/en/u/ana`);
    expect(meta(h, 'meta[property="og:locale"]')).toBe('en_US');
    expect(alts(h)).toEqual(set('/u/ana'));
    const vi = await get('/u/ana');
    expect(htmlLang(vi.body)).toBe('vi');
    expect(canon(head(vi.body))).toBe(`${SITE_ORIGIN}/u/ana`);
    expect(alts(head(vi.body))).toEqual(set('/u/ana'));
    expect(meta(head(vi.body), 'meta[property="og:locale"]')).toBe('vi_VN');
  });

  test('noindex pages carry no hreflang; missing entity → generic English + noindex', async () => {
    expect(alts(head((await get('/en/u/hidden')).body))).toEqual([]);
    expect(alts(head((await get('/en/replay/g1')).body))).toEqual([]);
    const g = await get('/en/u/ghost');
    const h = head(g.body);
    expect(g.status).toBe(404);
    expect(htmlLang(g.body)).toBe('en');
    expect(h.querySelector('title').textContent).toBe(GENERIC_EN.profile.title);
    expect(robots(h)).toBe('noindex, follow');
    expect(canon(h)).toBeNull();
    expect(h.querySelectorAll('title').length).toBe(1);
  });

  test('replay / puzzle / tournament in English', async () => {
    const r = head((await get('/en/replay/g-legacy')).body);
    expect(r.querySelector('title').textContent).toBe('Ana Nguyễn vs Hidden One — Gomoku Game — Play3CR');
    expect(meta(r, 'meta[name="description"]')).toMatch(/Hidden One won on time\. 4 moves\. Dec 5, 2026\.$/);
    const p = head((await get('/en/puzzle/7')).body);
    expect(p.querySelector('title').textContent).toBe('Mở đầu nhanh #7 — Gomoku Puzzle — Play3CR');
    expect(meta(p, 'meta[name="description"]')).toBe('Gomoku puzzle Mở đầu nhanh #7 on Play3CR: Freestyle rules, 15×15 board. Find the winning move.');
    expect(canon(p)).toBe(`${SITE_ORIGIN}/en/puzzle/pz-ok`);
    const t = head((await get('/en/tournament.html?id=t-open')).body);
    expect(t.querySelector('title').textContent).toBe('Cúp Mùa Đông — Gomoku Tournament — Play3CR');
    expect(canon(t)).toBe(`${SITE_ORIGIN}/en/tournament.html?id=t-open`);
    expect(alts(t)).toEqual(set('/tournament.html?id=t-open'));
    expect(JSON.parse(t.querySelector('script[type="application/ld+json"]').textContent).url).toBe(`${SITE_ORIGIN}/en/tournament.html?id=t-open`);
  });

  test('hostile name stays escaped in English tags', async () => {
    const body = (await get('/en/replay/g-xss')).body;
    expect(body).not.toContain('<script>alert(1)');
    expect(head(body).querySelector('title').textContent).toBe(`${XSS} vs Guest — Gomoku Game — Play3CR`);
  });

  test.each([['/', 'home'], ['/login.html', 'login'], ['/rankings.html', 'rankings'], ['/clubs.html', 'clubs'], ['/puzzles', 'puzzles']])(
    'static %s: vi keeps its block + hreflang; /en rebuilds it in English', async (p, key) => {
      const vi = await get(p);
      const hv = head(vi.body);
      expect(hv.querySelector('title').textContent).toMatch(/Cờ Caro/);
      expect(canon(hv)).toBe(SITE_ORIGIN + p);
      expect(alts(hv)).toEqual(set(p));
      const en = await get('/en' + (p === '/' ? '/' : p));
      const he = head(en.body);
      expect(htmlLang(en.body)).toBe('en');
      expect(he.querySelector('title').textContent).toBe(STATIC_EN[key].title);
      expect(he.querySelectorAll('title').length).toBe(1);
      expect(meta(he, 'meta[name="description"]')).toBe(STATIC_EN[key].description);
      expect(canon(he)).toBe(SITE_ORIGIN + '/en' + p);
      expect(alts(he)).toEqual(set(p));
    });

  test('club page (no canonical): English text, no canonical/hreflang', async () => {
    const he = head((await get('/en/c/abc')).body);
    expect(he.querySelector('title').textContent).toBe(STATIC_EN.club.title);
    expect(canon(he)).toBeNull();
    expect(alts(he)).toEqual([]);
    expect(alts(head((await get('/c/abc')).body))).toEqual([]);
  });

  test('English page texts: ≤ 60 / ≤ 160, keyword "gomoku", brand last, equal to the client en i18n titles', () => {
    const src = fs.readFileSync(path.join(clientPath, 'js', 'i18n.js'), 'utf8');
    const enValue = (key) => { const all = [...src.matchAll(new RegExp(`'${key.replace('.', '\\.')}': '([^']*)'`, 'g'))]; return all[all.length - 1][1]; };
    for (const d of [...Object.values(STATIC_EN), ...Object.values(GENERIC_EN)]) {
      expect(d.title.length).toBeLessThanOrEqual(TITLE_MAX);
      expect(d.title).toMatch(/Gomoku.* — Play3CR$/);
      expect(d.description.length).toBeLessThanOrEqual(DESC_MAX);
      expect(d.description.toLowerCase()).toContain('gomoku');
      if (d.i18n) expect(d.title).toBe(enValue(d.i18n));
    }
  });

  test('sitemap: vi + en for every page, each with the full alternate set', async () => {
    const xml = (await get('/sitemap.xml')).body;
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
    const locs = urls.map((u) => /<loc>([^<]+)<\/loc>/.exec(u)[1]);
    expect(locs).toEqual(expect.arrayContaining([`${SITE_ORIGIN}/en/`, `${SITE_ORIGIN}/en/u/ana`, `${SITE_ORIGIN}/en/puzzle/pz-ok`,
      `${SITE_ORIGIN}/en/tournament.html?id=t-open`.replace('&', '&amp;')]));
    expect(locs.filter((l) => l.startsWith(SITE_ORIGIN + '/en')).length).toBe(locs.length / 2);
    for (const u of urls) expect((u.match(/<xhtml:link rel="alternate" hreflang="(vi|en|x-default)"/g) || []).length).toBe(3);
    expect(xml).not.toContain('/en/replay/');
  });
});

describe('#614: site JSON-LD, club status, entity lookup failure', () => {
  const graph = (h) => JSON.parse(h.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  test.each([['/', 'vi', `${SITE_ORIGIN}/`, 'en_US'], ['/en/', 'en', `${SITE_ORIGIN}/en/`, 'vi_VN']])(
    '%s has WebSite + Organization and the other og:locale', async (p, lang, url, other) => {
      const h = head((await get(p)).body);
      expect(graph(h)).toMatchObject([{ '@type': 'WebSite', url, inLanguage: lang }, { '@type': 'Organization', url: `${SITE_ORIGIN}/` }]);
      expect(meta(h, 'meta[property="og:locale:alternate"]')).toBe(other);
    });
  test('only the home page carries it', async () => {
    expect(head((await get('/rankings.html')).body).querySelector('script[type="application/ld+json"]')).toBeNull();
  });
  test('club: unknown or hidden → 404, public → 200; both languages noindex', async () => {
    db.prepare("INSERT INTO clubs (id, slug, name, owner_id, created_at, hidden) VALUES ('c-pub', 'pub', 'Pub', 'u-ana', ?, 0), ('c-hid', 'hid', 'Hid', 'u-ana', ?, 1)").run(NOW, NOW);
    expect((await get('/c/nope')).status).toBe(404);
    expect((await get('/c/hid')).status).toBe(404);
    for (const p of ['/c/pub', '/en/c/pub']) {
      const r = await get(p);
      expect(r.status).toBe(200);
      expect(robots(head(r.body))).toBe('noindex, follow');
    }
  });
  test('a DB error while loading the entity is not a 404', () => {
    const throwing = { get id() { throw new Error('db'); }, username: 'x' };
    const r = renderEntity(path.join(clientPath, 'puzzle.html'), 'puzzle', throwing, 'vi');
    expect(r.missing).toBe(false);
  });
});

test('#614: with V2_ROOT on, a tournament is /tournament?id= in canonical, JSON-LD, hreflang and sitemap', () => {
  const config = require('../config');
  const was = config.V2_ROOT;
  config.V2_ROOT = true;
  try {
    const url = `${SITE_ORIGIN}/tournament?id=t-open`;
    const m = metaFor('tournament', { id: 't-open' }, 'vi');
    expect([m.url, m.jsonLd.url, m.alternates[0].href]).toEqual([url, url, url]);
    expect(sitemapEntities().map((e) => e.path)).toContain('/tournament?id=t-open');
  } finally { config.V2_ROOT = was; }
});

describe('#616: bilingual static rules/strategy guides & vi home title', () => {
  const altsOf = (h) => [...h.querySelectorAll('link[rel="alternate"][hreflang]')]
    .map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')]);
  const altSet = (p) => [['vi', `${SITE_ORIGIN}${p}`], ['en', `${SITE_ORIGIN}/en${p}`], ['x-default', `${SITE_ORIGIN}${p}`]];

  test('vi / title includes Cờ Caro, Gomoku, Elo within 60 chars', async () => {
    const h = head((await get('/')).body);
    const t = h.querySelector('title').textContent;
    expect(t.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(t).toMatch(/Cờ Caro/);
    expect(t).toMatch(/Gomoku/);
    expect(t).toMatch(/Elo/);
    expect(t).toMatch(/ — Play3CR$/);
  });

  test.each(GUIDE_PATHS)('%s renders full static HTML, BreadcrumbList JSON-LD, canonical + hreflang in vi and en', async (p) => {
    for (const [lang, reqPath, otherPath] of [['vi', p, `/en${p}`], ['en', `/en${p}`, p]]) {
      const r = await get(reqPath);
      expect(r.status).toBe(200);
      const doc = new JSDOM(r.body).window.document;
      expect(doc.documentElement.lang).toBe(lang);
      const h = doc.head;
      const title = h.querySelector('title').textContent;
      const desc = meta(h, 'meta[name="description"]');
      expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
      expect(title).toMatch(/ — Play3CR$/);
      expect(desc.length).toBeLessThanOrEqual(DESC_MAX);
      expect(desc.toLowerCase()).toContain(lang === 'vi' ? 'cờ caro' : 'gomoku');
      expect(h.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(SITE_ORIGIN + reqPath);
      expect(altsOf(h)).toEqual(altSet(p));
      expect(meta(h, 'meta[property="og:locale"]')).toBe(lang === 'vi' ? 'vi_VN' : 'en_US');
      expect(meta(h, 'meta[property="og:locale:alternate"]')).toBe(lang === 'vi' ? 'en_US' : 'vi_VN');

      const ld = JSON.parse(h.querySelector('script[type="application/ld+json"]').textContent);
      expect(ld['@type']).toBe('BreadcrumbList');
      const crumbs = [...doc.querySelectorAll('.gd-crumb ol li')];
      expect(ld.itemListElement).toHaveLength(crumbs.length);
      expect(ld.itemListElement[ld.itemListElement.length - 1].item).toBe(SITE_ORIGIN + reqPath);
      expect(ld.itemListElement.map((x) => x.name)).toEqual(crumbs.map((li) => li.textContent.trim()));

      expect(doc.querySelectorAll('article h1')).toHaveLength(1);
      expect(doc.querySelectorAll('article h2').length).toBeGreaterThanOrEqual(2);
      expect(doc.querySelectorAll('.rg-board').length).toBeGreaterThanOrEqual(1);
      expect(doc.querySelector(`a[href="${otherPath}"]`)).not.toBeNull();
      expect(doc.querySelector(`a[href="${lang === 'en' ? '/en' : ''}/puzzles"]`)).not.toBeNull();
      expect(doc.querySelector(`a[href="${lang === 'en' ? '/en' : ''}/#rooms"]`)).not.toBeNull();
      // Don't promise playing vs AI/bots.
      expect(r.body.toLowerCase()).not.toMatch(/chơi với máy|play vs ai|play against ai|play against bots/);
    }
  });

  test('/guides redirects 301 to /rules; unknown guide slug answers 404', async () => {
    const rVi = await get('/guides');
    expect(rVi.status).toBe(301);
    expect(rVi.headers.location).toBe('/rules');
    const rEn = await get('/en/guides');
    expect(rEn.status).toBe(301);
    expect(rEn.headers.location).toBe('/en/rules');
    expect((await get('/guides/unknown-guide')).status).toBe(404);
    expect((await get('/en/guides/unknown-guide')).status).toBe(404);
  });

  test('sitemap lists every guide page in both vi and en', async () => {
    const xml = (await get('/sitemap.xml')).body;
    for (const p of GUIDE_PATHS) {
      expect(xml).toContain(`<loc>${SITE_ORIGIN}${p}</loc>`);
      expect(xml).toContain(`<loc>${SITE_ORIGIN}/en${p}</loc>`);
    }
  });
});
