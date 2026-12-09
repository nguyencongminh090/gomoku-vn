'use strict';

/**
 * serve.js — the v2 SPA prototype under /v2 (F580, features/v2-architecture). Mounted only when V2_ENABLED=true.
 *
 * Everything stays below one prefix, so /api, /socket.io, /og, oauth-complete, offline and diagnostic never reach
 * this router. /en/v2/… arrives here too: enPrefix() strips /en first and the SPA reads the language from the URL.
 *
 * COOP/COEP go on EVERY response: cross-origin isolation is decided once per document load, so a single HTML
 * response without COEP would lose the multi-thread engine for the whole SPA visit (#408).
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const { ENGINE_COEP } = require('../config/csp');
const directRoute = require('../socket/direct-route');
const { geoFromHeaders } = require('../utils/geo');
const { readSessionIdFromHeader } = require('../utils/session-cookie');
const { ROUTES, routeFor, shellLang, renderShell } = require('./shell');

const IMMUTABLE = 'public, max-age=31536000, immutable';

/** SPA routes. The .html names are what v1's shared SocketClient/session.js redirect to (relative URLs). */
const SPA_ROUTES = new Set(Object.keys(ROUTES));

const DIST = path.join(__dirname, '..', '..', 'client-v2', 'dist');

/** @param {{ distDir?: string, directCfg?: object|null, sessionManager?: object|null }} [opts] */
function createV2Router({ distDir = DIST, directCfg = null, sessionManager = null } = {}) {
  const router = express.Router();
  const indexFile = path.join(distDir, 'index.html');
  const shellFile = path.join(distDir, 'shell.json');

  // #589: one page per (route, language), rebuilt when a new build lands. No shell.json → the plain index.html.
  let built = { mtime: -1, index: '', manifest: null, pages: new Map() };
  function page(name, lang) {
    const mtime = fs.statSync(indexFile).mtimeMs;
    if (mtime !== built.mtime) {
      let manifest = null;
      try { manifest = JSON.parse(fs.readFileSync(shellFile, 'utf8')); } catch { /* older build */ }
      built = { mtime, index: fs.readFileSync(indexFile, 'utf8'), manifest, pages: new Map() };
    }
    if (!built.manifest) return built.index;
    const key = `${name}:${lang}`;
    if (!built.pages.has(key)) built.pages.set(key, renderShell(built.index, built.manifest, name, lang));
    return built.pages.get(key);
  }

  router.use((req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', ENGINE_COEP);
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  // #415: SPA login / account switch uses fetch (no HTML document load), so refresh or clear the single-use
  // `gvn_sock` nonce cookie before SocketClient opens the new session's connection.
  router.get('/direct-route', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (directCfg && directCfg.enabled && sessionManager && !directRoute.isDirectRequest(req, directCfg.port)) {
      const { country } = geoFromHeaders(req.headers);
      const sid = readSessionIdFromHeader(req.headers.cookie);
      const session = sid && country && directCfg.countries.has(country) ? sessionManager.getValidSession(sid) : null;
      const base = { httpOnly: false, sameSite: 'strict', secure: !!req.secure, path: '/' };
      if (session) {
        const value = JSON.stringify({ u: directCfg.url, n: directRoute.issueNonce(session.sessionId, country) });
        res.cookie(directRoute.ROUTE_COOKIE, value, { ...base, maxAge: directRoute.NONCE_TTL_MS });
      } else if (String(req.headers.cookie || '').includes(`${directRoute.ROUTE_COOKIE}=`)) {
        res.clearCookie(directRoute.ROUTE_COOKIE, base);
      }
    }
    res.status(204).end();
  });

  // Vite names every file by content hash. A missing one is a real 404, never the SPA page.
  router.use('/assets', express.static(path.join(distDir, 'assets'), {
    index: false, setHeaders: (res) => res.setHeader('Cache-Control', IMMUTABLE),
  }), (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.status(404).type('text/plain').send('Not found');
  });

  router.get('*', (req, res) => {
    const p = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
    // A v1 page the prototype does not have (tournament.html after an assigned match, …): the v1 page opens.
    if (!routeFor(p) && /^\/[a-z-]+\.html$/.test(p)) {
      const q = req.originalUrl.indexOf('?');
      return res.redirect(302, (req.lang === 'en' ? '/en' : '') + p + (q < 0 ? '' : req.originalUrl.slice(q)));
    }
    res.setHeader('Cache-Control', 'no-cache');
    if (!fs.existsSync(indexFile)) {
      return res.status(503).type('text/plain').send('v2 is not built: npm --prefix client-v2 run build');
    }
    res.setHeader('Vary', 'Cookie'); // the shell's language may come from the play3cr_lang cookie
    res.status(routeFor(p) ? 200 : 404);
    return res.type('html').send(page(routeFor(p) || 'missing', shellLang(req)));
  });

  return router;
}

module.exports = { createV2Router, SPA_ROUTES };
