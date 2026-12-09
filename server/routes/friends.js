// @ts-check
'use strict';

/**
 * friends.js — REST API for friendships (#198 slice 1). Rules live in FriendService.
 *
 * GET    /api/friends                    {friends, incoming, outgoing}
 * GET    /api/friends/search?q=          find players by username / display name (≥ 2 chars, ≤ 8 hits)
 * GET    /api/friends/code               my shareable code {code: "name#1234"}; search accepts it as an exact match
 * POST   /api/friends/:username          send a request (or accept a crossed one)
 * POST   /api/friends/:username/accept   accept their request
 * DELETE /api/friends/:username          cancel / decline / unfriend
 * GET    /api/friends/:username/summary  {with, rating, h2h, last5, games, friendship} — chat profile pane (#370)
 * Members only — guests get 403 GUEST_FORBIDDEN.
 */

const express = require('express');
const rateLimit = /** @type {typeof import('express-rate-limit').rateLimit} */ (/** @type {any} */ (require('express-rate-limit')));
const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const { verifyToken } = require('../middleware/auth');
const { rejectGuests } = require('../middleware/guest-guard');
const svc = require('../managers/FriendService');
const { validateQuery } = require('../contracts/http');
const { friendSearchQuerySchema } = require('../contracts/social');

const router = express.Router();
const keyGenerator = (req) => ipKeyGenerator(getClientIpFromReq(req) || '');
// #372: social.html polls GET / every 10 s for presence (~90 req / 15 min per open tab). A per-IP
// budget alone would 429 members sharing one IP (CGNAT, school/café) — so a loose per-IP flood guard
// here, and the real budget per member after auth.
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 1500, keyGenerator }));
const writeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 120, keyGenerator });
const userLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, keyGenerator: (req) => 'u:' + req.user.userId });

const member = [verifyToken, rejectGuests('Khách không dùng được bạn bè.'), userLimiter];

const h = (fn) => (req, res, next) => {
  try {
    fn(req, res);
  } catch (err) {
    if (err instanceof svc.FriendError) return res.status(err.status).json({ error: err.message, code: err.code });
    next(err);
  }
};

router.get('/', ...member, h((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(svc.list(req.user.userId));
}));

const searchLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, keyGenerator });

router.get('/search', ...member, searchLimiter, validateQuery(friendSearchQuerySchema), h((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ results: svc.search(req.user.userId, req.validatedQuery.q) });
}));

router.get('/code', ...member, h((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ code: svc.myCode(req.user.userId) });
}));

router.get('/:username/summary', ...member, h((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(svc.summary(req.user.userId, req.params.username));
}));

router.post('/:username', ...member, writeLimiter, h((req, res) => {
  res.status(201).json({ status: svc.request(req.user.userId, req.params.username) });
}));

router.post('/:username/accept', ...member, writeLimiter, h((req, res) => {
  res.json({ status: svc.acceptRequest(req.user.userId, req.params.username) });
}));

router.delete('/:username', ...member, writeLimiter, h((req, res) => {
  res.json({ status: svc.remove(req.user.userId, req.params.username) });
}));

module.exports = router;
