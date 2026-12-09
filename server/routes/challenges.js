// @ts-check
'use strict';

/**
 * challenges.js — REST API for friend challenges (#198 slice 3). Rules in ChallengeService.
 *
 * GET    /api/challenges               {incoming, outgoing}
 * GET    /api/challenges/online        {players: [{userId, username, displayName, avatarUrl}]} — Home picker (#361):
 *                                       visibly-online members I may challenge (one-shot, no lobby subscription)
 * POST   /api/challenges               {to: username, settings, games, stake} → challenge (#222;
 *                                       legacy {rule, time, rated} still accepted)
 * POST   /api/challenges/:id/accept    recipient → {roomId}
 * DELETE /api/challenges/:id           recipient declines / sender cancels (idempotent)
 * Members only. Rule / time values are the quick-match chips (B197).
 */

const express = require('express');
const rateLimit = /** @type {typeof import('express-rate-limit').rateLimit} */ (/** @type {any} */ (require('express-rate-limit')));
const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const { verifyToken } = require('../middleware/auth');
const { rejectGuests } = require('../middleware/guest-guard');
const svc = require('../managers/ChallengeService');
const { validateBody } = require('../contracts/http');
const { challengeSendBodySchema } = require('../contracts/challenges');

const router = express.Router();
const keyGenerator = (req) => ipKeyGenerator(getClientIpFromReq(req) || '');
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 600, keyGenerator }));
const writeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 120, keyGenerator });

router.use(verifyToken, rejectGuests('Khách không thách đấu được.'));

const h = (fn) => (req, res, next) => {
  try {
    fn(req, res);
  } catch (err) {
    if (err instanceof svc.ChallengeError) return res.status(err.status).json({ error: err.message, code: err.code });
    next(err);
  }
};

router.get('/', h((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(svc.list(req.user.userId));
}));

router.get('/online', h((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ players: svc.onlineCandidates(req.user.userId) });
}));

router.post('/', writeLimiter, express.json({ limit: '1kb' }), validateBody(challengeSendBodySchema), h((req, res) => {
  const b = req.validatedBody;
  res.status(201).json(svc.send(req.user.userId, b.to, b));
}));

router.post('/:id/accept', writeLimiter, h((req, res) => {
  res.json(svc.accept(req.user.userId, req.params.id, getClientIpFromReq(req)));
}));

router.delete('/:id', writeLimiter, h((req, res) => {
  svc.close(req.user.userId, req.params.id);
  res.json({ ok: true });
}));

module.exports = router;
