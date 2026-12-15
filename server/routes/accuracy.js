// @ts-check
'use strict';

/**
 * accuracy.js — /api/accuracy (#645). Members only; the queue is for the engine owner's account.
 *
 * GET  /api/accuracy/games/:id?source=tournament   {canRequest, status, result}
 * POST /api/accuracy/games/:id  {source?}          ask for a check, same body back
 * GET  /api/accuracy/queue                         pending checks (owner)
 * POST /api/accuracy/queue/:id/decline             (owner)
 */

const express = require('express');
const rateLimit = /** @type {typeof import('express-rate-limit').rateLimit} */ (/** @type {any} */ (require('express-rate-limit')));
const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const { verifyToken } = require('../middleware/auth');
const { rejectGuests } = require('../middleware/guest-guard');
const svc = require('../managers/AccuracyService');

const router = express.Router();
const keyGenerator = (req) => ipKeyGenerator(getClientIpFromReq(req) || '');
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 600, keyGenerator }));
router.use(verifyToken, rejectGuests());

const write = [rateLimit({ windowMs: 60 * 60 * 1000, max: 120, keyGenerator }), express.json({ limit: '1kb' })];

const h = (fn) => (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(fn(req.user.userId, req));
  } catch (err) {
    if (err instanceof svc.AccuracyError) return res.status(err.status).json({ error: err.message, code: err.code });
    next(err);
  }
};
const gameId = (req) => String(req.params.id).slice(0, 64);

router.get('/games/:id', h((userId, req) => svc.get(userId, gameId(req), req.query.source)));
router.post('/games/:id', ...write, h((userId, req) => svc.request(userId, gameId(req), req.body && req.body.source)));
router.get('/queue', h((userId) => svc.queue(userId)));
router.post('/queue/:id/decline', ...write, h((userId, req) => svc.decline(userId, req.params.id)));

module.exports = router;
