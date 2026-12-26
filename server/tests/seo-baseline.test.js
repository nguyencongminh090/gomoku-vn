'use strict';

/**
 * seo-baseline.test.js — TODO.md #545: robots.txt / sitemap.xml, real 404 for file-like unknown
 * paths, X-Robots-Tag only on test hosts, and the static head tags of every client page.
 */

const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const {
  SITE_ORIGIN, sitemapPaths, buildRobotsTxt, buildSitemapXml, isFileLikePath, noindexHosts, seoRouter,
} = require('../middleware/seo');

const clientPath = path.join(__dirname, '..', 'seo', 'templates'); // #638 4c: head-only SEO templates

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app).listen(0, '127.0.0.1', () => resolve(server));
  });
}

function get(server, urlPath, headers = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: urlPath, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

describe('robots.txt / sitemap.xml content', () => {
  test('robots disallows the API, socket and engine paths and points at the sitemap', () => {
    const txt = buildRobotsTxt();
    const disallow = txt.split('\n').filter((l) => l.startsWith('Disallow:'));
    expect(disallow).toEqual(['Disallow: /api/', 'Disallow: /socket.io/', 'Disallow: /engine/']);
    expect(txt).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
    expect(txt).not.toMatch(/Disallow: \/(js|css|assets)/);
  });

  test('sitemap lists every fixed public URL, absolute, and nothing per-entity', () => {
    const xml = buildSitemapXml();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(sitemapPaths()).toEqual([
      '/', '/rankings', '/puzzles', '/clubs',
      '/rules', '/guides/caro-rules', '/guides/renju', '/guides/wall-portal',
      '/terms', '/privacy', '/fair-play',
    ]); // #614: no login page; #616: bilingual guide pages
    expect(locs).toEqual(sitemapPaths().flatMap((p) => [SITE_ORIGIN + p, SITE_ORIGIN + '/en' + p])); // #548: vi + en
    expect(locs.every((l) => l.startsWith('https://play3cr.win/'))).toBe(true);
    expect(locs.some((l) => /\/(replay|u|c|puzzle)\//.test(l))).toBe(false);
  });
});

// #721: Google applies the most specific (longest) matching rule; Allow wins a tie.
function allowed(txt, url) {
  const best = txt.split('\n').map((l) => /^(Allow|Disallow): (.+)$/.exec(l)).filter(Boolean)
    .filter(([, , p]) => new RegExp('^' + p.replace(/[.?+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')).test(url))
    .sort((a, b) => b[2].length - a[2].length || (a[1] === 'Allow' ? -1 : 1))[0];
  return !best || best[1] === 'Allow';
}

describe('#721: a renderer obeying robots.txt can load what the public pages show', () => {
  // Recorded from production, signed out, page by page.
  test.each([
    '/api/home', '/api/rankings?category=freestyle&context=1', '/api/puzzles?level=easy', '/api/puzzles/progress',
    '/api/puzzles/abc', '/api/puzzles/abc/solvers', '/api/clubs?page=1&q=', '/api/clubs/some-club?category=freestyle',
    '/api/clubs/some-club/avatar?v=1', '/api/profile/ana', '/api/profile/ana/rating-history?category=freestyle&days=90',
    '/api/profile/avatar/abc.webp?v=1', '/api/tournaments/abc/public',
  ])('%s is crawlable', (url) => expect(allowed(buildRobotsTxt(), url)).toBe(true));
  test.each([
    '/api/auth/google', '/api/admin/me', '/api/shell', '/api/friends', '/api/dm', '/api/notifications', '/api/games/abc',
    '/api/tournaments/abc', '/socket.io/?EIO=4', '/engine/x.wasm',
  ])('%s stays blocked', (url) => expect(allowed(buildRobotsTxt(), url)).toBe(false));
});

describe('isFileLikePath', () => {
  test.each(['/robots2.txt', '/nope.txt', '/feed.xml', '/x.png', '/js/old.js', '/.env', '/wp-login.php', '/a/b.JSON'])(
    '%s → file', (p) => expect(isFileLikePath(p)).toBe(true));
  test.each(['/', '/forum.html', '/lobby', '/some/page', '', undefined, '/u/john.doe/x'])(
    '%s → page (keeps login fallback)', (p) => expect(isFileLikePath(p)).toBe(false));
});

describe('seo middleware over HTTP', () => {
  let server;
  beforeAll(async () => {
    const app = express();
    app.use(noindexHosts({ hosts: 'dev.play3cr.win' }));
    app.use(seoRouter());
    app.get('*', (req, res) => {
      if (isFileLikePath(req.path)) return res.status(404).type('text/plain').send('Not found');
      return res.type('html').send('<!doctype html><title>login</title>');
    });
    server = await listen(app);
  });
  afterAll(() => new Promise((r) => server.close(r)));

  test('robots.txt is text/plain with short cache', async () => {
    const r = await get(server, '/robots.txt');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^text\/plain/);
    expect(r.headers['cache-control']).toBe('public, max-age=3600');
    expect(r.body).toBe(buildRobotsTxt());
  });

  test('sitemap.xml is application/xml', async () => {
    const r = await get(server, '/sitemap.xml');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/xml/);
    expect(r.body).toBe(buildSitemapXml());
  });

  test('unknown file-like path is a 404, unknown page still gets the HTML fallback', async () => {
    expect((await get(server, '/nope.txt')).status).toBe(404);
    const page = await get(server, '/old-forum');
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toMatch(/^text\/html/);
  });

  test('#721: API answers are crawlable but never indexed; the test-host value wins', async () => {
    expect((await get(server, '/api/rankings')).headers['x-robots-tag']).toBe('noindex');
    expect((await get(server, '/api/rankings', { Host: 'dev.play3cr.win' })).headers['x-robots-tag']).toBe('noindex, nofollow');
    expect((await get(server, '/rankings')).headers['x-robots-tag']).toBeUndefined();
  });

  test.each([
    ['dev host', 'dev.play3cr.win', 'noindex, nofollow'],
    ['dev host with port + case', 'DEV.play3cr.win:443', 'noindex, nofollow'],
    ['prod host', 'play3cr.win', undefined],
    ['other host', 'evil-dev.play3cr.win', undefined],
  ])('X-Robots-Tag on %s', async (_n, host, expected) => {
    const r = await get(server, '/robots.txt', { Host: host });
    expect(r.headers['x-robots-tag']).toBe(expected);
  });

  test('default host list is dev.play3cr.win only; empty env disables it', () => {
    const run = (mw, host) => {
      const headers = {};
      mw({ headers: { host } }, { setHeader: (k, v) => { headers[k] = v; } }, () => {});
      return headers['X-Robots-Tag'];
    };
    const saved = process.env.NOINDEX_HOSTS;
    delete process.env.NOINDEX_HOSTS;
    try {
      expect(run(noindexHosts(), 'dev.play3cr.win')).toBe('noindex, nofollow');
      expect(run(noindexHosts(), 'play3cr.win')).toBeUndefined();
      expect(run(noindexHosts({ hosts: '' }), 'dev.play3cr.win')).toBeUndefined();
    } finally {
      if (saved !== undefined) process.env.NOINDEX_HOSTS = saved;
    }
  });
});

describe('client page head tags', () => {
  const CANONICAL = {
    'index.html': '/', 'login.html': '/login.html', 'rankings.html': '/rankings.html',
    'puzzles.html': '/puzzles', 'clubs.html': '/clubs.html',
  };
  const DYNAMIC = ['club.html', 'profile.html', 'puzzle.html', 'replay.html', 'tournament.html',
    'tournament-match.html', 'social.html'];
  // #614: private pages and bare shells with nothing of their own to index.
  const DYNAMIC_NOINDEX = ['club.html', 'profile.html', 'tournament-match.html', 'social.html'];
  const NOINDEX = ['admin.html', 'settings.html', 'offline.html', 'puzzle-editor.html',
    'puzzles-mine.html', 'room.html', 'diagnostic.html', 'oauth-complete.html'];
  // #636: these three live in standalone/ (served at the same URLs), outside client/.
  const STANDALONE = ['offline.html', 'diagnostic.html', 'oauth-complete.html'];
  const standalonePath = path.join(__dirname, '..', '..', 'standalone');
  const head = (f) => new JSDOM(fs.readFileSync(path.join(STANDALONE.includes(f) ? standalonePath : clientPath, f), 'utf8')).window.document.head;
  const meta = (h, sel) => h.querySelector(sel)?.getAttribute('content');

  test('every client page is classified', () => {
    const all = [...fs.readdirSync(clientPath), ...fs.readdirSync(standalonePath)].filter((f) => f.endsWith('.html') && !f.includes('mockup')).sort();
    expect([...Object.keys(CANONICAL), ...DYNAMIC, ...NOINDEX].sort()).toEqual(all);
  });

  test.each([...Object.keys(CANONICAL), ...DYNAMIC])('%s has description + OG + twitter card', (f) => {
    const h = head(f);
    expect(meta(h, 'meta[name="description"]')).toBeTruthy();
    expect(meta(h, 'meta[property="og:title"]')).toBe(h.querySelector('title').textContent);
    expect(meta(h, 'meta[property="og:description"]')).toBe(meta(h, 'meta[name="description"]'));
    expect(meta(h, 'meta[property="og:image"]')).toBe(`${SITE_ORIGIN}/assets/brand/og-default.png`);
    expect(meta(h, 'meta[property="og:locale"]')).toBe('vi_VN');
    expect(meta(h, 'meta[name="twitter:card"]')).toBe('summary_large_image');
    if (DYNAMIC_NOINDEX.includes(f)) expect(meta(h, 'meta[name="robots"]')).toBe('noindex, follow');
    else expect(h.querySelector('meta[name="robots"]')).toBeNull();
  });

  test.each(Object.entries(CANONICAL))('%s canonical + og:url = %s', (f, p) => {
    const h = head(f);
    expect(h.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(SITE_ORIGIN + p);
    expect(meta(h, 'meta[property="og:url"]')).toBe(SITE_ORIGIN + p);
  });

  test.each(DYNAMIC)('%s (one HTML for many URLs) has no static canonical/og:url', (f) => {
    const h = head(f);
    expect(h.querySelector('link[rel="canonical"]')).toBeNull();
    expect(h.querySelector('meta[property="og:url"]')).toBeNull();
  });

  test.each(NOINDEX)('%s is noindex', (f) => {
    expect(meta(head(f), 'meta[name="robots"]')).toMatch(/noindex/);
  });

  test('og image exists and is 1200x630', () => {
    const buf = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'assets', 'brand', 'og-default.png'));
    expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1200, 630]);
  });
});
