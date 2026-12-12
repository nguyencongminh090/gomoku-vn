'use strict';
/**
 * static-root.js — the real static trees server/index.js serves after #638 4c (no client/ any more): public/ first,
 * then v2's shared dir (so /js/i18n.js and /css/main.css are real files), then a tmp dir with an index.html fixture
 * that links a real stylesheet. Same order as the server: public, then the rest.
 */
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const PUBLIC = path.join(ROOT, 'public');
const SHARED = path.join(ROOT, 'client-v2', 'src', 'shared');

function mountStaticRoot(app, staticOptions) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'static-root-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><link rel="stylesheet" href="css/main.css?v=1"><title>x</title><!-- ' + 'padding '.repeat(400) + ' -->');
  app.use(express.static(PUBLIC, staticOptions));
  app.use(express.static(SHARED, staticOptions));
  app.use(express.static(dir, staticOptions));
  return () => fs.rmSync(dir, { recursive: true, force: true });
}

module.exports = { mountStaticRoot, PUBLIC, SHARED };
