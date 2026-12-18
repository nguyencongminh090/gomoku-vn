'use strict';

const express = require('express');
const compression = require('compression');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { createV2Router } = require('../v2/serve');

let dist, server;
const source = Buffer.from('/* hello */'.repeat(300));
const variants = { br: zlib.brotliCompressSync(source), gzip: zlib.gzipSync(source) };

beforeAll(async () => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'variants-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  for (const name of ['x-1.js', 'x-1.css', 'old.js']) fs.writeFileSync(path.join(dist, 'assets', name), source);
  for (const [enc, bytes] of Object.entries(variants)) {
    const root = path.join(dist, 'encoded', enc);
    fs.mkdirSync(root, { recursive: true });
    for (const name of ['x-1.js', 'x-1.css']) fs.writeFileSync(path.join(root, name), bytes);
  }
  const app = express();
  app.use(compression());
  app.use('/v2', createV2Router({ distDir: dist }));
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
});
afterAll(() => { server.close(); fs.rmSync(dist, { recursive: true }); });

function read(name, accept, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: '/v2/assets/' + name, method,
      headers: { 'Accept-Encoding': accept, ...headers } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test.each([
  ['gzip, deflate, br, zstd', 'br'], ['br;q=0, gzip', 'gzip'], ['gzip;q=1, br;q=0.5', 'gzip'],
  ['br, gzip;q=0', 'br'], ['identity', undefined],
])('serves the prebuilt variant for %s without re-encoding', async (accept, enc) => {
  const r = await read('x-1.js?v=abc', accept);
  const bytes = variants[enc] || source;
  expect(r.status).toBe(200);
  expect(r.headers['content-encoding']).toBe(enc);
  expect(r.headers['content-length']).toBe(String(bytes.length));
  expect(r.headers['content-type']).toMatch(/javascript/);
  expect(r.headers.vary).toContain('Accept-Encoding');
  expect(r.headers['cache-control']).toContain('immutable');
  expect(r.bytes.equals(bytes)).toBe(true);
});

test('CSS, HEAD, revalidation, ranges, old builds and missing hashes', async () => {
  const head = await read('x-1.css', 'br', {}, 'HEAD');
  expect(head.headers['content-type']).toMatch(/text\/css/);
  expect(head.headers['content-encoding']).toBe('br');
  expect(head.bytes.length).toBe(0);
  expect((await read('x-1.css', 'br', { 'If-None-Match': head.headers.etag })).status).toBe(304);
  expect((await read('x-1.js', 'identity', { Range: 'bytes=0-3' })).bytes).toEqual(source.subarray(0, 4));
  expect(zlib.gunzipSync((await read('old.js', 'gzip')).bytes).equals(source)).toBe(true);
  expect((await read('gone.js', 'br')).status).toBe(404);
});
