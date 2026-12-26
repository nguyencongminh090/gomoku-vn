'use strict';

/**
 * seo.js — crawler-facing baseline (TODO.md #545).
 *
 * - robots.txt / sitemap.xml are served here, before express.static: files under client/ get the
 *   year-long immutable policy (they carry no `?v=`), which would freeze these at the edge.
 * - Test hosts (dev.play3cr.win serves the same files with a stale DB) get `X-Robots-Tag: noindex`
 *   on every response. Host-matched, so it can never be copied to prod by a config file; robots.txt
 *   stays permissive there so crawlers can actually see the noindex.
 * - The catch-all answers unknown URLs with login.html; `isFileLikePath` lets it 404 asset-looking
 *   paths instead (soft-404s otherwise get indexed as copies of the login page).
 *
 * Config: NOINDEX_HOSTS=a.example,b.example (default dev.play3cr.win).
 */

const { GUIDE_PATHS, LEGAL_PATHS } = require('../seo/guides-content');

const SITE_ORIGIN = 'https://play3cr.win';
const DEFAULT_NOINDEX_HOSTS = 'dev.play3cr.win';

/**
 * Fixed public URLs; per-entity pages come from `entities` (server/seo/sitemap-entities.js, #546).
 * No login page (#614): it competed with `/` for the brand query.
 */
const sitemapPaths = () => ['/', '/rankings', '/puzzles', '/clubs', ...GUIDE_PATHS, ...LEGAL_PATHS];

const FILE_EXT_RE = /\.(txt|xml|json|webmanifest|png|jpe?g|gif|webp|avif|svg|ico|js|mjs|css|map|woff2?|ttf|otf|wasm|mp3|ogg|wav|zip|gz|php|env|bak|sql|db)$/i;

function parseHosts(v) {
  return String(v || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}

function hostOf(req) {
  return String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
}

/**
 * The logged-out reads the indexable pages render from (#721). Blocked, Google's renderer got only the load error
 * (soft 404). A new public page that reads another API needs its entry here. The JSON itself stays out of the
 * index through the X-Robots-Tag in seoRouter.
 */
const RENDER_API = ['/api/home', '/api/rankings', '/api/puzzles', '/api/clubs', '/api/profile/', '/api/tournaments/*/public'];

function buildRobotsTxt(origin = SITE_ORIGIN) {
  return [
    'User-agent: *',
    'Disallow: /api/',
    ...RENDER_API.map((p) => `Allow: ${p}`),
    'Disallow: /socket.io/',
    'Disallow: /engine/',
    'Allow: /',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Each page twice — vi (plain path) and en (`/en` + path, #548) — each listing the full hreflang set
 * incl. itself, x-default → vi (Google "Localized versions": fully-qualified URLs, return links).
 * @param {{path:string, lastmod?:string|null}[]} [entities]
 */
function buildSitemapXml(origin = SITE_ORIGIN, paths = sitemapPaths(), entities = []) {
  const pages = [...paths.map((p) => ({ path: p, lastmod: null })), ...entities];
  const urls = [];
  for (const e of pages) {
    const vi = xmlEscape(origin + e.path);
    const en = xmlEscape(origin + '/en' + e.path);
    const links = `<xhtml:link rel="alternate" hreflang="vi" href="${vi}"/>`
      + `<xhtml:link rel="alternate" hreflang="en" href="${en}"/>`
      + `<xhtml:link rel="alternate" hreflang="x-default" href="${vi}"/>`;
    const last = e.lastmod ? `<lastmod>${xmlEscape(e.lastmod)}</lastmod>` : '';
    urls.push(`  <url><loc>${vi}</loc>${last}${links}</url>`, `  <url><loc>${en}</loc>${last}${links}</url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}

/** Unknown path that names a file (not a page): answer 404 instead of the login page. */
function isFileLikePath(p) {
  return FILE_EXT_RE.test(String(p || ''));
}

function noindexHosts({ hosts = process.env.NOINDEX_HOSTS ?? DEFAULT_NOINDEX_HOSTS } = {}) {
  const set = new Set(parseHosts(hosts));
  return (req, res, next) => {
    if (set.size && set.has(hostOf(req))) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  };
}

/**
 * @param {{entities?: () => {path:string, lastmod?:string|null}[], ttlMs?: number}} [opts]
 *   `entities` is read at most once per `ttlMs`; if it throws, the fixed paths are still served.
 */
function seoRouter({ entities = null, ttlMs = 60 * 60 * 1000 } = {}) {
  const robots = buildRobotsTxt();
  let cached = null; let cachedAt = 0;
  const sitemap = () => {
    if (!entities) return buildSitemapXml();
    if (cached && Date.now() - cachedAt < ttlMs) return cached;
    let list = [];
    try { list = entities(); } catch (_) { list = []; }
    cached = buildSitemapXml(SITE_ORIGIN, sitemapPaths(), list);
    cachedAt = Date.now();
    return cached;
  };
  return (req, res, next) => {
    // Never over the test-host value set by noindexHosts.
    if (req.path.startsWith('/api/') && !res.getHeader('X-Robots-Tag')) res.setHeader('X-Robots-Tag', 'noindex');
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let body; let type;
    if (req.path === '/robots.txt') { body = robots; type = 'text/plain; charset=utf-8'; }
    else if (req.path === '/sitemap.xml') { body = sitemap(); type = 'application/xml; charset=utf-8'; }
    else return next();
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(body);
  };
}

module.exports = {
  SITE_ORIGIN, sitemapPaths, buildRobotsTxt, buildSitemapXml, isFileLikePath, noindexHosts, seoRouter,
};
