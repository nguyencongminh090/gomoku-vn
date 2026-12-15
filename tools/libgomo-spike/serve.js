'use strict';
// Static server for the browser pass. Serves files only (no app server, no DB). COOP/COEP make the page cross-origin
// isolated so the multi-thread Rapfi build (SharedArrayBuffer) works.
const http = require('http');
const fs = require('fs');
const path = require('path');
const ENGINE = path.resolve(__dirname, '../../server/engine-files/d0373e3738fd');
const ROUTES = {
  '/': path.join(__dirname, 'live.html'),
  '/live.js': path.join(__dirname, 'live.js'),
  '/spike.worker.js': path.join(__dirname, 'dist/spike.worker.js'),
  '/gomo.js': path.join(__dirname, 'dist/gomo.js'),
  '/gomo.wasm': path.join(__dirname, 'vendor/gomo.wasm'),
  '/rapfi-v3.ext': path.join(__dirname, 'vendor/rapfi-v3.ext'),
};
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.ext': 'text/plain' };

function start(port = 0, engine = ENGINE) {
  const server = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    let file = ROUTES[u];
    const m = /^\/engine\/(rapfi-(?:multi|single)-simd128\.(?:js|wasm|data))$/.exec(u);
    if (m) file = path.join(engine, m[1]);
    if (!file || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, port: server.address().port })));
}
module.exports = { start };
if (require.main === module) start(8099).then(({ port }) => console.log(`http://127.0.0.1:${port}/`));
