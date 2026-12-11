'use strict';

/**
 * urls.js — the one canonical form of the pages that have two URLs (#614).
 * V2_ROOT on: clean paths (what v2's nav links to). Off: v1's `.html` files, so a rollback never leaves a
 * canonical pointing at a redirect. config is read per call.
 */

const config = require('../config');

const HAS_HTML = new Set(['/login', '/rankings', '/clubs', '/tournament']);

const cleanUrls = () => !!config.V2_ROOT;

/** App path of page `p`, given in its clean form; pages with a single URL pass through. */
const pagePath = (p) => (!cleanUrls() && HAS_HTML.has(p) ? `${p}.html` : p);

/** v1 file URL → clean path, redirected while V2_ROOT is on (server/v2/serve.js). */
const HTML_TO_CLEAN = {
  '/login.html': '/login', '/rankings.html': '/rankings', '/clubs.html': '/clubs',
  '/puzzles.html': '/puzzles', '/tournament.html': '/tournament',
};

module.exports = { cleanUrls, pagePath, HTML_TO_CLEAN };
