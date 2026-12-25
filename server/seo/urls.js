'use strict';

/**
 * urls.js — the one canonical form of the pages that have two URLs (#614).
 * Clean paths are the only form (what v2's nav links to); the old `.html` URLs 301 to them (server/v2/serve.js).
 * The V2_ROOT switch that could bring the `.html` canonicals back was retired in #638.
 */

/** v1 file URL → clean path, redirected (server/v2/serve.js). */
const HTML_TO_CLEAN = {
  '/index.html': '/', '/login.html': '/login', '/rankings.html': '/rankings', '/clubs.html': '/clubs',
  '/puzzles.html': '/puzzles', '/tournament.html': '/tournament',
};

module.exports = { HTML_TO_CLEAN };
