// @ts-check
'use strict';
/**
 * accuracy-source.js — the GPL source offer for the Accuracy Check engine and client (#645).
 *
 * Anonymous and independent of ENGINE_LEASES_ENABLED: the offer must be up before the first engine download and stay
 * up after leases end. Files are staged by tools/stage-accuracy-offer.sh and copied to `<dir>/<build>/<archive>/`
 * (not in git). Until then every path is a 404. Only listed offers and file names are served.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');

const DEFAULT_DIR = path.join(__dirname, '..', 'source-files', 'accuracy');

/** Published packages as `<build>/<first 12 hex of the archive's SHA-256>`, newest last. Keep older published ones. */
const OFFERS = Object.freeze(['72b5777a56c7/dcb888e6851d']);

const TEXT = 'text/plain; charset=utf-8';
const TYPES = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['source.tar.gz', 'application/gzip'],
  ['notices.tar.gz', 'application/gzip'],
  ['source.sha256', TEXT],
  ['checksums.txt', TEXT],
  ['SHA256SUMS', TEXT],
  ['LICENSE', TEXT],
  ['NOTICE.md', TEXT],
]);

/** @param {{ dir?: string, offers?: readonly string[] }} [opts] */
function createAccuracySourceRouter({ dir = DEFAULT_DIR, offers = OFFERS } = {}) {
  const router = express.Router();
  const installed = (id) => offers.includes(id) && fs.existsSync(path.join(dir, id, 'index.html'));
  const notFound = (res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).type('text/plain').send('Not found');
  };
  const redirect = (req, res, id) => {
    if (!installed(id)) return notFound(res);
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, `${req.baseUrl}/${id}/`);
  };

  router.get('/', (req, res) => redirect(req, res, offers[offers.length - 1]));

  router.get('/:build/:archive/:file?', (req, res) => {
    const { build, archive, file } = req.params;
    const id = `${build}/${archive}`;
    // The page's links are relative, so it only works below a trailing slash.
    if (!file && !req.path.endsWith('/')) return redirect(req, res, id);
    const name = file || 'index.html';
    const type = TYPES.get(name);
    if (!type || !installed(id)) return notFound(res);
    res.setHeader('Content-Type', type);
    // Revalidated, not immutable: the archive hash in the URL does not cover the page or the notices.
    res.setHeader('Cache-Control', 'no-cache');
    // `root` keeps the dotfile check off the parent directories (packages are staged below ~/.local).
    return res.sendFile(name, { root: path.resolve(dir, id), cacheControl: false }, (err) => {
      if (err && !res.headersSent) notFound(res);
    });
  });

  router.use((req, res) => notFound(res));
  return router;
}

module.exports = { createAccuracySourceRouter, OFFERS, OFFER_FILES: [...TYPES.keys()] };
