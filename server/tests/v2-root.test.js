'use strict';
/**
 * #599: the v2 SPA served at `/` (V2_ROOT). SEO <head> identical to v1's for the same URL, isolation headers on every
 * page, only SPA routes taken (everything else falls through to v1), /v2 pages redirect to the root, the build stamp
 * is visible to the deploy health check, and v2's clean URLs still open v1 pages with the switch off (rollback).
 */
jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const express = require('express');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { db } = require('../db/connection');
require('../db/database');
const { enPrefix } = require('../seo/lang');
const { seoPage, staticSeoPage, clubVisible } = require('../seo/page-meta');
const { seoRouter, SITE_ORIGIN } = require('../middleware/seo');
const { JSDOM } = require('jsdom');
const { seoTags } = require('../v2/seo-head');
const { createV2Router, createV2RootPages, v1AliasRouter, STAMP_HEADER } = require('../v2/serve');
const { renderShell } = require('../v2/shell');
const { ENGINE_COEP } = require('../config/csp');

const CLIENT = path.join(__dirname, '..', '..', 'client');
const SHA = 'a'.repeat(40);
const INDEX = '<!DOCTYPE html>\n<html lang="vi">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="robots" content="noindex" />\n'
  + '  <title>Play3CR v2</title>\n  <script type="module" src="/v2/assets/index-1.js"></script>\n</head>\n<body class="pl">\n  <div id="app"></div>\n</body>\n</html>';
const MANIFEST = {
  routes: { rankings: { js: ['assets/rankings-1.js'], css: [] } },
  i18n: { vi: 'assets/vi-1.js', en: 'assets/en-1.js' },
  text: {
    vi: { 'shell.lobby': 'Sảnh', 'lobby.rankings': 'Xếp hạng', 'landing.title': 'Chơi cờ caro online với người thật' },
    en: { 'shell.lobby': 'Lobby', 'lobby.rankings': 'Rankings', 'landing.title': 'Play gomoku online against real people' },
  },
};

const listen = async (app) => {
  const server = http.createServer(app).listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
};

let dist; let v2; let v1; let bare;
beforeAll(async () => {
  db.pragma('foreign_keys = OFF');
  db.prepare(`INSERT INTO users (id, username, password_hash, display_name, created_at, hide_history)
    VALUES ('u-ana', 'ana', 'x', 'Ana Nguyễn', '2026-12-05T03:00:00.000Z', 0)`).run();
  db.prepare(`INSERT INTO ratings (user_id, category, rating, rd, volatility, games, updated_at)
    VALUES ('u-ana', 'freestyle', 1712.4, 60, 0.06, 30, '2026-12-05T03:00:00.000Z')`).run();

  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-root-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), INDEX);
  fs.writeFileSync(path.join(dist, 'shell.json'), JSON.stringify(MANIFEST));
  fs.writeFileSync(path.join(dist, 'BUILD_COMMIT'), `${SHA}\n`);
  fs.writeFileSync(path.join(dist, 'assets', 'a-1.js'), 'x');
  fs.writeFileSync(path.join(dist, 'assets', 'hero-1.avif'), 'x');

  // The server's order: enPrefix → /v2 → root pages → v1 (here a 418 stub) → catch-all with the SPA's 404.
  const a = express();
  a.use(enPrefix());
  a.use('/v2', createV2Router({ distDir: dist, root: true }));
  const root = createV2RootPages({ distDir: dist });
  a.use(root.router);
  a.get('/nope', (req, res) => { if (!root.missing(req, res)) res.status(500).end(); });
  a.use((req, res) => res.status(418).send('v1'));
  v2 = await listen(a);

  // v1's routes for the same URLs, as server/index.js mounts them.
  const b = express();
  b.use(enPrefix());
  for (const [route, file, page] of [['/', 'index.html', 'home'], ['/index.html', 'index.html', 'home'], ['/login.html', 'login.html', 'login'],
    ['/rankings.html', 'rankings.html', 'rankings'], ['/clubs.html', 'clubs.html', 'clubs']]) b.get(route, staticSeoPage(path.join(CLIENT, file), page));
  b.get('/tournament.html', seoPage(path.join(CLIENT, 'tournament.html'), 'tournament', (req) => ({ id: String(req.query.id || '') })));
  b.get('/c/:slug', staticSeoPage(path.join(CLIENT, 'club.html'), 'club', undefined, (req) => !clubVisible(req.params.slug)));
  b.get('/puzzles', staticSeoPage(path.join(CLIENT, 'puzzles.html'), 'puzzles'));
  b.get('/puzzle/:id', seoPage(path.join(CLIENT, 'puzzle.html'), 'puzzle', (req) => ({ id: req.params.id })));
  b.get('/replay/:id', seoPage(path.join(CLIENT, 'replay.html'), 'replay', (req) => ({ id: req.params.id })));
  b.get('/u/:username', seoPage(path.join(CLIENT, 'profile.html'), 'profile', (req) => ({ username: req.params.username })));
  b.use(express.static(CLIENT));
  v1 = await listen(b);

  // No build: the root pages step aside.
  const c = express();
  c.use(createV2RootPages({ distDir: path.join(dist, 'none') }).router);
  c.use((req, res) => res.status(418).send('v1'));
  bare = await listen(c);
});
afterAll(() => {
  for (const s of [v2, v1, bare]) s.server.close();
  fs.rmSync(dist, { recursive: true, force: true });
});

const get = (s, p, headers = {}) => fetch(s.base + p, { redirect: 'manual', headers });

describe('SEO head = v1 for the same URL', () => {
  test.each([
    '/', '/en/', '/index.html', '/login.html', '/en/login.html', '/rankings.html', '/clubs.html', '/en/clubs.html', '/puzzles', '/en/puzzles',
    '/u/ana', '/en/u/ana',
    '/room.html', '/settings.html', '/social.html', '/admin.html', '/puzzles-mine.html', '/puzzle-editor.html', '/tournament-match.html',
  ].map((p) => [p, 200]).concat(['/c/some-club', '/u/nobody', '/replay/nope', '/puzzle/nope', '/tournament.html?id=999',
    '/en/tournament.html?id=999'].map((p) => [p, 404])))('%s → %i', async (p, status) => { // #614: soft 404s are real 404s
    const [r2, r1] = await Promise.all([get(v2, p), get(v1, p)]);
    expect(r2.status).toBe(status);
    expect(r1.status).toBe(status);
    const [h2, h1] = await Promise.all([r2.text(), r1.text()]);
    expect(seoTags(h2)).toEqual(seoTags(h1));
    expect(seoTags(h2).length).toBeGreaterThan(0);
    expect(h2.match(/<title>/g)).toHaveLength(1);
    expect(/<meta name="robots"[^>]*noindex/.test(h2)).toBe(/<meta name="robots"[^>]*noindex/.test(h1));
    expect(h2).toMatch(`<html lang="${p.startsWith('/en/') ? 'en' : 'vi'}"`);
    expect(r2.headers.get('x-robots-tag')).toBeNull();
    expect(r2.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(r2.headers.get('cross-origin-embedder-policy')).toBe(ENGINE_COEP);
    expect(r2.headers.get(STAMP_HEADER)).toBe(SHA);
    expect(r2.headers.get('cache-control')).toBe('no-cache');
  });

  test('the indexed profile keeps its entity meta (title, canonical, hreflang)', async () => {
    const tags = seoTags(await (await get(v2, '/u/ana')).text());
    expect(tags.join('\n')).toMatch('Ana Nguyễn');
    expect(tags).toContain('<link rel="canonical" href="https://play3cr.win/u/ana" />');
    expect(tags.some((t) => t.includes('hreflang="en"'))).toBe(true);
  });

  test.each(['/u/ana', '/en/u/ana'])('#615: %s carries the entity name and its meta description, no language link', async (p) => {
    const doc = new JSDOM(await (await get(v2, p)).text()).window.document;
    const seed = doc.querySelector('#app main .seed');
    expect(seed.querySelector('h1').textContent).toBe('Ana Nguyễn');
    expect(seed.querySelector('p').textContent).toBe(doc.querySelector('meta[name="description"]').content);
    expect(seed.querySelector('.lang-alt')).toBeNull();
  });

  test('#615: an unknown profile has no summary', async () => {
    expect(await (await get(v2, '/u/nobody')).text()).not.toContain('data-seed');
  });

  test('v2-only clean URLs take the matching v1 page head; /lab stays noindex', async () => {
    const rank = seoTags(await (await get(v2, '/rankings')).text());
    expect(rank).toEqual(seoTags(await (await get(v1, '/rankings.html')).text()));
    const lab = await (await get(v2, '/lab')).text();
    expect(lab).toMatch('<meta name="robots" content="noindex" />');
    expect(lab.match(/<title>/g)).toHaveLength(1);
  });

  test('the shell links live at the root', async () => {
    const html = await (await get(v2, '/rankings')).text();
    expect(html).toMatch('<a class="is-active" aria-current="page" href="/rankings">');
    expect(html).not.toMatch(/href="\/v2\/(?!assets)/);
    expect(html).toMatch('<link rel="modulepreload" crossorigin href="/v2/assets/rankings-1.js">');
    expect(await (await get(v2, '/en/rankings')).text()).toMatch('href="/en/rankings"');
  });
});

describe('#602: the landing is in the HTML of / for visitors without a session', () => {
  const cookie = `${require('../config').SESSION_COOKIE_NAME}=abc`;
  test.each([['/', 'Chơi cờ caro online với người thật'], ['/en/', 'Play gomoku online against real people']])('%s', async (p, title) => {
    const html = await (await get(v2, p)).text();
    expect(html).toContain(`<h1 class="hr-h1 c2-h1" id="c2-h1">${title}</h1>`); // #623: desktop slide 1 holds the one h1
    expect(html).toContain(`<h2 class="lp-title" id="pland-title">${title}</h2>`);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('class="hq-main"'); // #613: the frame the phone hero photo paints from
    expect(html).not.toContain('id="home-lamp"'); // v1's lamp module would mount on the empty frame and throw
    expect(html).toContain('data-testid="public-landing"');
    expect(html).not.toContain('<h1>Play3CR v2</h1>');
  });
  test.each([['root', () => v2, '/'], ['/index.html', () => v2, '/index.html']])('a session cookie gets no landing (%s)', async (_n, s, p) => {
    const res = await get(s(), p, { cookie });
    expect(res.headers.get('vary')).toContain('Cookie');
    const html = await res.text();
    expect(html).not.toContain('public-landing');
    expect(html).toContain('data-testid="rooms-section"'); // #604: v1's lobby box, no v2 heading
  });
  test('prototype mode: the page cache keeps the two variants apart', async () => {
    const a = express();
    a.use('/v2', createV2Router({ distDir: dist }));
    const s = await listen(a);
    try {
      const body = async (headers) => (await get(s, '/v2/', headers)).text();
      expect(await body()).toContain('public-landing');
      expect(await body({ cookie })).not.toContain('public-landing');
      expect(await body()).toContain('public-landing');
    } finally { s.server.close(); }
  });
});

describe('only SPA routes are taken', () => {
  test.each(['/api/x', '/og/x.png', '/oauth-complete.html', '/offline.html', '/diagnostic.html', '/sw.js', '/robots.txt', '/sitemap.xml',
    '/history.html?id=1', '/puzzles/review', '/engine/x', '/vendor/socket.io/x.js', '/healthz', '/club.html', '/css/style.css', '/x/y'])(
    '%s falls through to v1', async (p) => {
      expect((await get(v2, p)).status).toBe(418);
    });
  test('without a build every page falls through to v1', async () => {
    expect((await get(bare, '/')).status).toBe(418);
    expect((await get(bare, '/rankings')).status).toBe(418);
  });
  test('a relative login.html / index.html from a nested page goes to the real one', async () => {
    for (const [p, to] of [['/u/login.html', '/login.html'], ['/c/x/index.html?a=1', '/index.html?a=1'], ['/en/puzzles/login.html', '/en/login.html']]) {
      const r = await get(v2, p);
      expect([r.status, r.headers.get('location')]).toEqual([302, to]);
    }
  });
  test('not found: the SPA 404, isolated and noindex', async () => {
    const r = await get(v2, '/nope');
    expect(r.status).toBe(404);
    expect(r.headers.get('cross-origin-embedder-policy')).toBe(ENGINE_COEP);
    expect(await r.text()).toMatch('<meta name="robots" content="noindex" />');
  });
});

describe('/v2 in root mode', () => {
  test.each([['/v2', '/'], ['/v2/', '/'], ['/v2/rankings?x=1', '/rankings?x=1'], ['/en/v2/u/ana', '/en/u/ana'], ['/en/v2', '/en/']])(
    '%s → 302 %s', async (p, to) => {
      const r = await get(v2, p);
      expect([r.status, r.headers.get('location')]).toEqual([302, to]);
    });
  // B603: a path starting // or /\\ is another origin to a browser. Raw http: fetch would turn \\ into /.
  test.each([['/v2///evil.example', '/evil.example'], ['/v2//evil.example?x=1', '/evil.example?x=1'],
    ['/v2/\\evil.example', '/evil.example'], ['/v2/\\/\\evil.example', '/evil.example'], ['/en/v2///evil.example', '/en/evil.example']])(
    '%s stays on this origin', async (p, to) => {
      const r = await new Promise((resolve, reject) => {
        http.get({ host: '127.0.0.1', port: v2.server.address().port, path: p }, (res) => { res.resume(); resolve(res); }).on('error', reject);
      });
      expect([r.statusCode, r.headers.location]).toEqual([302, to]);
    });
  test('built files and the route cookie stay under /v2, isolated and indexable', async () => {
    const a = await get(v2, '/v2/assets/a-1.js');
    expect(a.status).toBe(200);
    expect(a.headers.get('cross-origin-embedder-policy')).toBe(ENGINE_COEP);
    expect(a.headers.get('x-robots-tag')).toBeNull();
    expect((await get(v2, '/v2/assets/hero-1.avif')).headers.get('content-type')).toMatch(/^image\/avif\b/);
    expect((await get(v2, '/v2/direct-route')).status).toBe(204);
  });
});

// B603: names reach the head and the shell; `$&`, `$'` … in them are text, not String.replace patterns.
test('#602: the v2 document links the manifest and touch icon with absolute paths (installable from /u/x too)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'client-v2', 'index.html'), 'utf8');
  expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" vite-ignore />');
  expect(html).toMatch(/href="\/assets\/brand\/favicon\.svg\?v=[a-f0-9]{8}"/);
  expect(html).toMatch(/href="\/assets\/pwa\/apple-touch-icon\.png\?v=[a-f0-9]{8}"/);
  expect(html).toContain('<meta name="theme-color" content="#161512" />');
});

test('renderShell keeps `$` sequences literal', () => {
  const nasty = "a $& b $` c $' d $$ e";
  const manifest = { routes: { rankings: { js: [nasty], css: [] } }, i18n: {}, text: { vi: { 'rankings.h1': nasty } } };
  const html = renderShell(INDEX, manifest, 'rankings', 'vi', { seo: [`<title>${nasty}</title>`] });
  expect(html).toContain(`<title>${nasty}</title>`);
  expect(html).toContain(`href="/v2/${nasty}"`);
  expect(html).toContain('<h1 id="rk-h1">a $&#38; b $` c $&#39; d $$ e</h1>');
});

test('renderShell writes every route\'s CSS files for the SPA to scope sheets by route (#604)', () => {
  const manifest = { routes: { rankings: { js: [], css: ['assets/rankings-1.css'] }, home: { js: [], css: ['assets/home-1.css'] } }, i18n: {}, text: { vi: {} } };
  const html = renderShell(INDEX, manifest, 'rankings', 'vi');
  const m = /<script type="application\/json" id="v2-route-css">([^<]*)<\/script>/.exec(html);
  expect(JSON.parse(m[1])).toEqual({ rankings: ['assets/rankings-1.css'], home: ['assets/home-1.css'] });
  expect(html).toContain('<link rel="stylesheet" crossorigin href="/v2/assets/rankings-1.css">');
  expect(html).not.toContain('href="/v2/assets/home-1.css"');
});

test('signed out, the tournament list shell is the landing, as the client renders it (#604 E3: no jump)', () => {
  const manifest = { routes: { tournament: { js: [], css: [] } }, i18n: {}, text: { vi: {} } };
  const INDEX_PL = INDEX.replace('<body class="pl">', '<body class="pl pshell">');
  const out = renderShell(INDEX_PL, manifest, 'tournament', 'vi', { list: true });
  expect(out).toContain('<body class="zen-lobby pshell is-home">');
  expect(out).toContain('pland');
  // A tournament page (?id=) goes on to the login page: no landing left behind in the DOM.
  const detail = renderShell(INDEX_PL, manifest, 'tournament', 'vi');
  expect(detail).toContain('<body class="pl pshell">');
  expect(detail).not.toContain('pland');
  const inn = renderShell(INDEX_PL, manifest, 'tournament', 'vi', { signedIn: true, list: true });
  expect(inn).toContain('<body class="pl pshell">');
  expect(inn).not.toContain('pland');
});

test('the signed-out landing preloads the phone hero photo first and deprioritises JS (#606)', () => {
  const hero = { x1: '/v2/assets/home-hero-720-aaa.avif?v=1', x2: '/v2/assets/home-hero-1280-bbb.avif?v=2', type: 'image/avif' };
  const manifest = {
    routes: {
      home: { js: ['assets/home-1.js'], css: ['assets/home-1.css'] },
      rankings: { js: ['assets/rankings-1.js'], css: [] },
      tournament: { js: ['assets/tournament-1.js'], css: [] },
    },
    i18n: { vi: 'assets/vi-1.js', en: 'assets/en-1.js' },
    text: { vi: {}, en: {} },
    hero,
  };
  const link = `<link rel="preload" as="image" type="image/avif" href="${hero.x2}" imagesrcset="${hero.x1} 1x, ${hero.x2} 2x" media="(max-width: 860px)" fetchpriority="high">`;
  // No crossorigin: a CSS background is a no-cors request, a CORS preload would download the photo twice.
  for (const lang of ['vi', 'en']) {
    const html = renderShell(INDEX, manifest, 'home', lang, { app: '' });
    expect(html).toContain(link);
    expect(html.indexOf(link)).toBeLessThan(html.indexOf('<script type="module"'));
    expect(html).toContain('<script type="module" fetchpriority="low" src="/v2/assets/index-1.js"></script>');
    expect(html).not.toContain('rel="modulepreload"');
    expect(html).toContain('<link rel="stylesheet" crossorigin href="/v2/assets/home-1.css">');
  }
  // Backward-compat: an older manifest without hero.type still renders a valid preload without type="".
  const legacy = renderShell(INDEX, { ...manifest, hero: { x1: hero.x1, x2: hero.x2 } }, 'home', 'vi', { app: '' });
  expect(legacy).toContain(`<link rel="preload" as="image" href="${hero.x2}"`);
  expect(legacy).not.toContain('type="undefined"');

  const others = [
    renderShell(INDEX, manifest, 'home', 'vi', { signedIn: true }),
    renderShell(INDEX, manifest, 'rankings', 'vi'),
    renderShell(INDEX, manifest, 'tournament', 'vi', { list: true }),
  ];
  for (const html of others) {
    expect(html).not.toContain('as="image"');
    expect(html).not.toContain('fetchpriority="low"');
    expect(html).toContain('rel="modulepreload"');
  }
  expect(renderShell(INDEX, { ...manifest, hero: undefined }, 'home', 'vi')).not.toContain('as="image"'); // pre-#606 build
});

describe('rollback: V2_ROOT off', () => {
  let s;
  beforeAll(async () => {
    const a = express();
    a.use(enPrefix());
    a.use(v1AliasRouter());
    a.use((req, res) => res.status(418).send('v1'));
    s = await listen(a);
  });
  afterAll(() => s.server.close());
  test.each([['/room?id=AB12', '/room.html?id=AB12'], ['/rankings', '/rankings.html'], ['/en/tournaments', '/en/tournament.html'],
    ['/tournament-match?tournamentId=1&pairingId=p', '/tournament-match.html?tournamentId=1&pairingId=p'], ['/lab', '/']])(
    'v2 link %s opens v1 %s', async (p, to) => {
      const r = await get(s, p);
      expect([r.status, r.headers.get('location')]).toEqual([302, to]);
    });
  // '/Room?id=1' used to match (Express routes ignore case) and redirect to 'undefined?id=1': V2_ROOT on serves no /Room either.
  test.each(['/', '/room.html', '/puzzles', '/u/ana', '/admin', '/api/x', '/Room?id=1', '/RANKINGS'])('%s is untouched', async (p) => {
    expect((await get(s, p)).status).toBe(418);
  });
});

test('a signed-in shell marks <html> gvn-session, so v1 sheets do not paint the guest background (B608)', () => {
  const manifest = { routes: {}, i18n: {}, text: { vi: {}, en: {} } };
  for (const name of ['home', 'tournament']) {
    expect(renderShell(INDEX, manifest, name, 'vi', { signedIn: true })).toContain('<html lang="vi" class="gvn-session"');
    expect(renderShell(INDEX, manifest, name, 'vi')).not.toContain('gvn-session');
  }
});

// #614: one URL per page while V2_ROOT is on; .html again once it is off.
describe('canonical form follows V2_ROOT', () => {
  const config = require('../config');
  const canon = (html) => /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
  let was; let map;
  beforeAll(async () => {
    was = config.V2_ROOT;
    const a = express();
    a.use(seoRouter());
    map = await listen(a);
  });
  afterAll(() => { config.V2_ROOT = was; map.server.close(); });

  describe('on', () => {
    beforeAll(() => { config.V2_ROOT = true; });
    test.each([
      ['/rankings.html', '/rankings'], ['/en/login.html?e=1', '/en/login?e=1'], ['/clubs.html', '/clubs'],
      ['/puzzles.html', '/puzzles'], ['/tournament.html?id=7', '/tournament?id=7'], ['/u/login.html', '/login.html'],
    ])('%s → %s, never cached', async (p, to) => {
      const r = await get(v2, p);
      expect([r.status >= 301 && r.status <= 302, r.headers.get('location')]).toEqual([true, to]);
      if (r.status === 301) expect(r.headers.get('cache-control')).toBe('no-store');
    });
    test.each([['/rankings', '/rankings'], ['/en/clubs', '/en/clubs'], ['/login', '/login']])('%s canonical %s', async (p, c) => {
      const html = await (await get(v2, p)).text();
      expect(canon(html)).toBe(SITE_ORIGIN + c);
      expect(html).not.toMatch(/(canonical|alternate|og:url)[^>]*(rankings|clubs|login)\.html/);
    });
    test('without a build there is no redirect (v1 would send the clean path back)', async () => {
      expect((await get(bare, '/rankings.html')).status).toBe(418);
    });
    test('sitemap lists the clean paths', async () => {
      const xml = await (await get(map, '/sitemap.xml')).text();
      expect(xml).toContain(`<loc>${SITE_ORIGIN}/rankings</loc>`);
      expect(xml).not.toMatch(/\.html|\/login/);
    });
  });

  describe('off (rollback)', () => {
    beforeAll(() => { config.V2_ROOT = false; });
    test('the clean path goes to .html, which serves in place with an .html canonical: no loop', async () => {
      const a = express();
      a.use(v1AliasRouter());
      a.get('/rankings.html', staticSeoPage(path.join(CLIENT, 'rankings.html'), 'rankings'));
      const s = await listen(a);
      try {
        const hop = await get(s, '/rankings');
        expect([hop.status, hop.headers.get('location')]).toEqual([302, '/rankings.html']);
        const page = await get(s, '/rankings.html');
        expect(page.status).toBe(200);
        expect(canon(await page.text())).toBe(`${SITE_ORIGIN}/rankings.html`);
      } finally { s.server.close(); }
    });
  });
});
