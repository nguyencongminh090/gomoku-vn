'use strict';

/**
 * standalone-pages.test.js — #636: oauth-complete, offline (+ sw.js) and diagnostic are served from standalone/ at
 * their old URLs, with no client/ in the app at all (only mountStandalone is mounted here).
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const { mountStandalone, STANDALONE_DIR } = require('../standalone');

let server;
let base;

beforeAll(async () => {
  const app = express();
  mountStandalone(app);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const get = (url) => fetch(base + url);

describe('#636 standalone pages work without client/', () => {
  test.each(['/oauth-complete.html', '/offline.html', '/sw.js', '/diagnostic.html'])('%s → 200', async (url) => {
    const res = await get(url);
    expect(res.status).toBe(200);
  });

  test('oauth-complete is never cached (login-critical hop)', async () => {
    const res = await get('/oauth-complete.html');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
  });

  test.each(['/sw.js', '/offline.html'])('%s keeps a revalidated (not immutable) cache policy', async (url) => {
    const res = await get(url);
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });

  // Every local script/stylesheet the pages load from standalone/ or /shared resolves; /assets, /vendor are other
  // mounts (client/assets until stage 4, socket.io from node_modules, fonts).
  test.each(['oauth-complete.html', 'diagnostic.html'])('every standalone/shared ref of %s resolves', async (page) => {
    const html = fs.readFileSync(path.join(STANDALONE_DIR, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?v=[0-9a-f]+)?)"/g)].map((m) => m[1])
      .filter((r) => !/^(?:\/?vendor\/|\/?assets\/|https?:)/.test(r))
      .map((r) => (r.startsWith('/') ? r : `/${r}`));
    expect(refs.length).toBeGreaterThan(page === 'diagnostic.html' ? 8 : 1);
    for (const r of refs) expect([r, (await get(r)).status]).toEqual([r, 200]);
  });

  test('the diagnostic page runs the v2 room\'s clock core, not a third copy', () => {
    const html = fs.readFileSync(path.join(STANDALONE_DIR, 'diagnostic.html'), 'utf8');
    expect(html).toMatch(/src="\/shared\/js\/timer-sync-core\.js\?v=/);
    expect(fs.existsSync(path.join(STANDALONE_DIR, 'js', 'timer-sync-core.js'))).toBe(false);
  });

  test('server/index.js mounts standalone before client/ static', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
    const mount = src.indexOf('mountStandalone(app)');
    expect(mount).toBeGreaterThan(-1);
    expect(mount).toBeLessThan(src.indexOf('app.use(express.static(clientPath'));
  });
});
