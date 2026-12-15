// @ts-check
'use strict';
// P5 uses a fresh namespace to bypass previously immutable build URLs.
const path = require('path');
const express = require('express');
const { resolveBuild, ENGINE_FILE_NAME, ENGINE_BUILD_ID_RE } = require('../engine/build');
const { ERR } = require('../engine/constants');

const { readSessionIdFromHeader } = require('../utils/session-cookie');
const { recheck } = require('../socket/handlers/EngineHandler');
const CACHE = 'private, no-store';
const TYPES = { ext: 'text/plain; charset=utf-8', js: 'text/javascript; charset=utf-8', wasm: 'application/wasm', data: 'application/octet-stream' };

function createEngineFilesRouter({ getLeaseManager, dir, buildId = null }) {
  const router = express.Router();
  let build;
  const currentBuild = () => {
    if (build === undefined) build = resolveBuild({ dir, buildId });
    return build;
  };

  router.get('/p5/:buildId/:file', (req, res) => {
    res.setHeader('Cache-Control', 'no-store'); // for every refusal below
    const { buildId: id, file } = req.params;
    const m = ENGINE_FILE_NAME.exec(file);
    const b = currentBuild();
    if (!ENGINE_BUILD_ID_RE.test(id) || !m || !b || id !== b.buildId || !Object.values(b.variants).some((f) => Object.values(f).includes(file))) {
      return res.status(404).json({ code: ERR.NO_BUILD });
    }
    const lm = getLeaseManager();
    const lease = lm && lm.verifyToken(req.get('X-Engine-Token'));
    const sid = readSessionIdFromHeader(req.headers.cookie);
    if (!lease || !sid || lease.sessionId !== sid || lease.buildId !== id
        || !Object.values(b.variants[lease.variant] || {}).includes(file) || !recheck(lease)) return res.status(403).json({ code: ERR.BAD_TOKEN });
    lm.touch(lease.id);
    res.setHeader('Cache-Control', CACHE);
    res.setHeader('Content-Type', TYPES[path.extname(file).slice(1)]);
    return res.sendFile(path.join(b.dir, b.buildId, file), { dotfiles: 'deny', cacheControl: false, lastModified: false }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ code: ERR.NO_BUILD });
    });
  });

  return router;
}

module.exports = { createEngineFilesRouter, ENGINE_FILE_CACHE: CACHE };
