'use strict';

/** #645: the anonymous GPL source offer at /source/accuracy/ (server/routes/accuracy-source.js). */

const express = require('express');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { createAccuracySourceRouter, OFFERS, OFFER_FILES } = require('../routes/accuracy-source');

const OLD = 'aaaaaaaaaaaa/bbbbbbbbbbbb';
const CURRENT = 'aaaaaaaaaaaa/cccccccccccc';
const UNLISTED = 'aaaaaaaaaaaa/dddddddddddd';
const offers = [OLD, CURRENT];
let tmp;
let server;
let port;

/** Raw request: unlike fetch, it sends `..` segments as written and never follows a redirect. */
const get = (url, method = 'GET') => new Promise((resolve, reject) => {
  http.request({ host: '127.0.0.1', port, path: url, method }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject).end();
});

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'accuracy-source-'));
  // Hidden parent on purpose: the packages are staged below ~/.local.
  const dir = path.join(tmp, '.local', 'accuracy');
  for (const id of [...offers, UNLISTED]) {
    fs.mkdirSync(path.join(dir, id), { recursive: true });
    for (const f of [...OFFER_FILES, 'rapfi.wasm', '.env']) fs.writeFileSync(path.join(dir, id, f), `${id} ${f}`);
  }
  fs.writeFileSync(path.join(dir, 'private.txt'), 'private');
  const app = express();
  app.use('/source/accuracy', createAccuracySourceRouter({ dir, offers }));
  app.use('/absent', createAccuracySourceRouter({ dir: path.join(tmp, 'absent'), offers }));
  app.use((req, res) => res.status(418).send('fell through'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  port = server.address().port;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('#645 /source/accuracy/', () => {
  test.each(['/source/accuracy/', '/source/accuracy'])('%s redirects to the newest offer', async (url) => {
    const res = await get(url);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/source/accuracy/${CURRENT}/`);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  test('a leaf without its slash redirects, or the relative links of the page break', async () => {
    const res = await get(`/source/accuracy/${CURRENT}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/source/accuracy/${CURRENT}/`);
  });

  test.each(offers)('%s serves its page and every file, byte for byte, without a session', async (id) => {
    const page = await get(`/source/accuracy/${id}/`);
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toMatch(/^text\/html/);
    expect(page.body.toString()).toBe(`${id} index.html`);
    for (const f of OFFER_FILES) {
      const res = await get(`/source/accuracy/${id}/${f}`);
      expect([f, res.status, res.body.toString()]).toEqual([f, 200, `${id} ${f}`]);
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  test.each([
    ['source.tar.gz', /^application\/(x-)?gzip$/], ['notices.tar.gz', /^application\/(x-)?gzip$/],
    ['LICENSE', /^text\/plain/], ['NOTICE.md', /^text\/plain/], ['SHA256SUMS', /^text\/plain/],
    ['source.sha256', /^text\/plain/], ['checksums.txt', /^text\/plain/],
  ])('%s has a usable type and no transfer encoding a browser would undo', async (f, type) => {
    const res = await get(`/source/accuracy/${CURRENT}/${f}`);
    expect(res.headers['content-type']).toMatch(type);
    expect(res.headers['content-encoding']).toBeUndefined();
  });

  test('HEAD reports the size without a body', async () => {
    const res = await get(`/source/accuracy/${CURRENT}/source.tar.gz`, 'HEAD');
    expect(res.status).toBe(200);
    expect(Number(res.headers['content-length'])).toBe(`${CURRENT} source.tar.gz`.length);
    expect(res.body).toHaveLength(0);
  });

  test.each([
    `${CURRENT}/rapfi.wasm`, `${CURRENT}/.env`, `${CURRENT}/nope`, `${CURRENT}/../../private.txt`,
    `${CURRENT}/..%2f..%2fprivate.txt`, 'private.txt', 'aaaaaaaaaaaa/', `${UNLISTED}/`, UNLISTED,
    `${UNLISTED}/source.tar.gz`, '__proto__/constructor/',
  ])('%s is a plain 404 that no cache keeps', async (p) => {
    const res = await get(`/source/accuracy/${p}`);
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.toString()).toBe('Not found');
  });

  test.each(['/absent/', `/absent/${CURRENT}`, `/absent/${CURRENT}/`, `/absent/${CURRENT}/source.tar.gz`])(
    'nothing installed: %s is 404, never a redirect to a missing page', async (url) => {
      const res = await get(url);
      expect(res.status).toBe(404);
      expect(res.headers['cache-control']).toBe('no-store');
    });
});

test('the current offer is the package pinned by tools/stage-accuracy-offer.sh', () => {
  const sh = fs.readFileSync(path.join(__dirname, '..', '..', 'tools', 'stage-accuracy-offer.sh'), 'utf8');
  const build = /^build=([0-9a-f]{12})$/m.exec(sh)[1];
  const archive = /^archive=([0-9a-f]{64})$/m.exec(sh)[1];
  expect(OFFERS[OFFERS.length - 1]).toBe(`${build}/${archive.slice(0, 12)}`);
});
