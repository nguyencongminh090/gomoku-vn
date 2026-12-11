#!/usr/bin/env node
/* Static server for the home-redesign-v2 mockups, so they load the site's real files the way production does:
 *   /hr2/*  → features/home-redesign-v2/*   (the mockups)
 *   /v2/*   → client-v2/dist/*              (the production v2 CSS bundle: nav, tokens, components)
 *   /*      → client/*                      (tokens.css, board.js, fonts, phosphor sprite)
 * No CSP, no API: each mockup carries its own sample data. Usage: node features/home-redesign-v2/tools/serve.js [port] */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const PORT = Number(process.argv[2] || process.env.HR2_PORT || 3108);
const MOUNTS = [['/hr2/', path.join(ROOT, 'features/home-redesign-v2')], ['/v2/', path.join(ROOT, 'client-v2/dist')], ['/', path.join(ROOT, 'client')]];
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const [prefix, dir] = MOUNTS.find(([p]) => url.startsWith(p));
  let file = path.join(dir, url.slice(prefix.length));
  if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
}).listen(PORT, () => console.log(`home-redesign-v2 mockups on http://localhost:${PORT}/hr2/`));
