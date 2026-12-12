'use strict';

/**
 * serve.js — the v2 SPA (F580, features/v2-architecture).
 *
 * Two modes, one build (Vite base '/v2/': the files always live under /v2/assets):
 * - prototype (V2_ENABLED): pages under /v2 and /en/v2, noindex.
 * - root (V2_ROOT, #599): pages at `/` with v1's SEO <head> (seo-head.js); /v2/<page> redirects there. v1 (`client/`)
 *   stays on disk and comes back by turning V2_ROOT off (ops/vps/v2-switch.sh).
 *
 * Only paths in shell.js ROUTES are pages, so /api, /socket.io, /og, /engine, /vendor, robots/sitemap, health probes,
 * oauth-complete, offline, diagnostic (standalone/, #636) and every other v1 file never reach the SPA. enPrefix() strips /en first.
 *
 * COOP/COEP go on EVERY response: cross-origin isolation is decided once per document load, so a single HTML
 * response without COEP would lose the multi-thread engine for the whole SPA visit (#408).
 */

const express = require('express');
// Express 4's bundled `send`/`mime@1.6` maps `.avif` to `application/octet-stream`, which fails under Helmet's `nosniff` (#606).
express.static.mime.define({ 'image/avif': ['avif'] }, true);
const fs = require('fs');
const path = require('path');
const { ENGINE_COEP } = require('../config/csp');
const directRoute = require('../socket/direct-route');
const { geoFromHeaders } = require('../utils/geo');
const { readSessionIdFromHeader } = require('../utils/session-cookie');
const { ROUTES, routeFor, shellLang, renderShell } = require('./shell');
const { v1Seo } = require('./seo-head');
const { cleanUrls, HTML_TO_CLEAN } = require('../seo/urls');

const IMMUTABLE = 'public, max-age=31536000, immutable';

/** SPA routes. The .html names are what v1's shared SocketClient/session.js redirect to (relative URLs). */
const SPA_ROUTES = new Set(Object.keys(ROUTES));

const DIST = path.join(__dirname, '..', '..', 'client-v2', 'dist');

/** The file scripts/build-v2.js writes: the full commit hash the build came from. */
const STAMP_FILE = 'BUILD_COMMIT';
/** Response header carrying it, so the deploy health check can prove which build is live. */
const STAMP_HEADER = 'X-V2-Build';

function isolate(res) {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', ENGINE_COEP);
}

/** Path without trailing slashes ('/' stays). */
const trim = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/** `?…` of a request, or ''. */
const searchOf = (req) => { const q = req.originalUrl.indexOf('?'); return q < 0 ? '' : req.originalUrl.slice(q); };

/** The query the client router reads for path `p` (router.ts parse): /u/x → u, /replay/x + /puzzle/x → id, /c/x → slug. */
function routeQuery(p, search) {
  const query = new URLSearchParams(search);
  const m = /^\/(u|replay|puzzle|c)\/([^/]+)$/.exec(p);
  if (m) {
    try { query.set({ u: 'u', replay: 'id', puzzle: 'id', c: 'slug' }[m[1]], decodeURIComponent(m[2])); } catch { /* router: missing */ }
  }
  return query;
}

/**
 * The built index.html (+ shell.json + stamp), re-read when a new build lands (its mtime changes).
 * @param {string} distDir
 */
function distReader(distDir) {
  const indexFile = path.join(distDir, 'index.html');
  let built = { mtime: -1, index: '', manifest: null, stamp: '', pages: new Map() };
  return {
    exists: () => fs.existsSync(indexFile),
    load() {
      const mtime = fs.statSync(indexFile).mtimeMs;
      if (mtime !== built.mtime) {
        let manifest = null;
        try { manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'shell.json'), 'utf8')); } catch { /* older build */ }
        let stamp = '';
        try { stamp = fs.readFileSync(path.join(distDir, STAMP_FILE), 'utf8').trim(); } catch { /* dev build */ }
        built = { mtime, index: fs.readFileSync(indexFile, 'utf8'), manifest, stamp, pages: new Map() };
      }
      return built;
    },
  };
}

/** A session cookie is present (not validated: it only picks the static home shell, #602). */
const signedIn = (req) => !!readSessionIdFromHeader(req.headers.cookie);

/** The tournament list (no ?id): signed out, v1 shows index.html's landing there (#604 E3; shell.js renderShell). */
const tournamentList = (name, req) => name === 'tournament' && !req.query.id;

/** Sends the page for route `name`. Without opts.seo the build's own head (title + noindex) stays. */
function sendPage(res, b, status, name, lang, opts) {
  res.setHeader('Cache-Control', 'no-cache'); // never edge-cached: the language may come from a cookie
  res.setHeader('Vary', 'Cookie');
  if (b.stamp) res.setHeader(STAMP_HEADER, b.stamp);
  res.status(status).type('html');
  if (!b.manifest) return res.send(b.index);
  if (opts.seo) return res.send(renderShell(b.index, b.manifest, name, lang, opts));
  const key = `${opts.app}:${name}:${lang}:${!!opts.signedIn}:${!!opts.list}`;
  if (!b.pages.has(key)) b.pages.set(key, renderShell(b.index, b.manifest, name, lang, opts));
  return res.send(b.pages.get(key));
}

/**
 * Router mounted at /v2: built files, the #415 route-cookie refresh and, in prototype mode, the pages.
 * @param {{ distDir?: string, directCfg?: object|null, sessionManager?: object|null, root?: boolean }} [opts]
 */
function createV2Router({ distDir = DIST, directCfg = null, sessionManager = null, root = false } = {}) {
  const router = express.Router();
  const dist = distReader(distDir);

  router.use((req, res, next) => {
    isolate(res);
    if (!root) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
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
    const p = trim(req.path);
    const lang = req.lang === 'en' ? '/en' : '';
    // Root mode: the pages moved to `/`. 302, not 301: turning V2_ROOT off must not leave browsers on a cached hop.
    if (root) {
      res.setHeader('Cache-Control', 'no-cache');
      // B603: `//host` or `/\host` would leave the site, so the path starts with exactly one `/`.
      return res.redirect(302, `${lang}${p.replace(/^[/\\]+/, '/')}${searchOf(req)}`);
    }
    // A v1 page v2 does not have (club.html …): the v1 page opens.
    if (!routeFor(p) && /^\/[a-z-]+\.html$/.test(p)) return res.redirect(302, lang + p + searchOf(req));
    if (!dist.exists()) {
      res.setHeader('Cache-Control', 'no-cache');
      return res.status(503).type('text/plain').send('v2 is not built: npm --prefix client-v2 run build');
    }
    const name = routeFor(p) || 'missing';
    return sendPage(res, dist.load(), routeFor(p) ? 200 : 404, name, shellLang(req), { app: '/v2', signedIn: signedIn(req), list: tournamentList(name, req) });
  });

  return router;
}

/**
 * Root mode (#599): the v2 pages at `/`. `router` answers only shell.js ROUTES (anything else falls through to v1);
 * `missing` is the 404 page for the server's last catch-all. Without a build both step aside and v1 serves `/`:
 * the deploy health check (X-V2-Build = the deployed commit) is what catches that.
 * @param {{ distDir?: string, clientDir?: string }} [opts]
 */
function createV2RootPages({ distDir = DIST, clientDir } = {}) {
  const dist = distReader(distDir);
  const router = express.Router();

  router.get('*', (req, res, next) => {
    const p = trim(req.path);
    // v1's shared SocketClient/session.js send a tab to a RELATIVE login.html / index.html: from /u/x or /c/x that
    // is /u/login.html, which would read as a profile named "login.html".
    const rel = /^\/.+\/(login|index)\.html$/.exec(p);
    if (rel) {
      res.setHeader('Cache-Control', 'no-cache');
      return res.redirect(302, `${req.lang === 'en' ? '/en' : ''}/${rel[1]}.html${searchOf(req)}`);
    }
    const name = routeFor(p);
    if (!name || !dist.exists()) return next();
    // #614: one URL per page. 301 for crawlers, no-store so no browser keeps the hop after a V2_ROOT rollback
    // (v1AliasRouter sends the clean path back here). Only with a build: without one v1 would bounce it back.
    if (cleanUrls() && Object.hasOwn(HTML_TO_CLEAN, p)) {
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(301, `${req.lang === 'en' ? '/en' : ''}${HTML_TO_CLEAN[p]}${searchOf(req)}`);
    }
    let seo; let missing; let summary;
    try { ({ tags: seo, missing, summary } = v1Seo(name, routeQuery(p, searchOf(req)), req.lang === 'en' ? 'en' : 'vi', clientDir)); } catch (err) { return next(err); }
    isolate(res);
    return sendPage(res, dist.load(), missing ? 404 : 200, name, shellLang(req), { app: '', seo, summary, signedIn: signedIn(req), list: tournamentList(name, req) });
  });

  /** Sends the SPA's not-found page; false when there is no build (the caller serves v1's). */
  function missing(req, res) {
    if (!dist.exists()) return false;
    isolate(res);
    sendPage(res, dist.load(), 404, 'missing', shellLang(req), { app: '' });
    return true;
  }

  return { router, missing };
}

/**
 * Rollback safety (#599): with V2_ROOT off, v1 owns `/` again, but links v2 handed out (room invites `/room?id=`,
 * `/rankings`, `/tournaments` …) must still open the matching v1 page instead of the login fallback.
 */
const V1_ALIASES = {
  '/room': '/room.html', '/login': '/login.html', '/rankings': '/rankings.html', '/social': '/social.html',
  '/settings': '/settings.html', '/profile': '/profile.html', '/clubs': '/clubs.html', '/tournaments': '/tournament.html',
  '/tournament': '/tournament.html', '/tournament-match': '/tournament-match.html', '/replay': '/replay.html', '/lab': '/',
};

function v1AliasRouter() {
  // Case-sensitive like the V1_ALIASES lookup and shell.js ROUTES: `/Room` must not match and redirect to `undefined`.
  const router = express.Router({ caseSensitive: true });
  router.get(Object.keys(V1_ALIASES), (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.redirect(302, `${req.lang === 'en' ? '/en' : ''}${V1_ALIASES[trim(req.path)]}${searchOf(req)}`);
  });
  return router;
}

module.exports = { createV2Router, createV2RootPages, v1AliasRouter, V1_ALIASES, SPA_ROUTES, STAMP_FILE, STAMP_HEADER, routeQuery };
