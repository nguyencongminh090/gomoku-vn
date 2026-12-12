'use strict';

/**
 * standalone.js — #636 (retire v1, stage 3): the pages that are not SPA routes and must outlive client/.
 *
 * standalone/ holds oauth-complete.html (Google login landing, auth.js redirects there), offline.html + sw.js
 * (the PWA worker v2's pwa.ts registers at /sw.js) and diagnostic.html + js/diag (the /diag latency page). They keep
 * their old URLs. The classic scripts / CSS they share with the app (session.js, i18n.js, board.js,
 * timer-sync-core.js, tokens.css, components.css) are v2's copies in client-v2/src/shared, served at /shared/js and
 * /shared/css, so /diag runs the same clock maths as the live room. Icons/brand/fonts under /assets and /vendor/fonts
 * still come from client/ (shared with v2 itself: stage 4).
 */

const express = require('express');
const path = require('path');
const { staticOptions } = require('./config/staticCache');

const STANDALONE_DIR = path.join(__dirname, '..', 'standalone');
const SHARED_DIR = path.join(__dirname, '..', 'client-v2', 'src', 'shared');

/**
 * Mounts the standalone pages and /shared on `app`. Call before client/'s express.static.
 * @param {import('express').Express} app
 * @param {{ standaloneDir?: string, sharedDir?: string }} [opts]
 */
function mountStandalone(app, { standaloneDir = STANDALONE_DIR, sharedDir = SHARED_DIR } = {}) {
  // Login-critical hop: never an edge or browser copy (the profile rides in the fragment, but the page must be fresh).
  app.get('/oauth-complete.html', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(standaloneDir, 'oauth-complete.html'));
  });
  app.use(express.static(standaloneDir, staticOptions));
  app.use('/shared/js', express.static(path.join(sharedDir, 'js'), { ...staticOptions, index: false }));
  app.use('/shared/css', express.static(path.join(sharedDir, 'css'), { ...staticOptions, index: false }));
}

module.exports = { mountStandalone, STANDALONE_DIR, SHARED_DIR };
