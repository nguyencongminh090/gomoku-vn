// @ts-check
'use strict';

const { frameOf } = require('../managers/rank-cache');

/**
 * rankings.js — REST API for the leaderboards (#176).
 *
 * GET /api/rankings?category=&page=&limit=&q=  — public, paginated, cached ~30 s; q = name search
 *                                                (rows keep their true rank), rows carry delta7 + club
 *   scope=vn      → only members whose country is VN (public, cached like `all`)
 *   scope=friends → only the caller's friends + the caller (private, never cached; 401 when logged out)
 *   scope=club    → only members of the caller's clubs (private like friends; no club → empty list)
 *   context=1     → uncached player neighborhood and scoped weekly movers, independent of search
 * GET /api/rankings/me?scope=               — the caller's rank in every category
 *
 * Categories are RatingService.CATEGORIES (the winning rule); ratings are
 * per rule, not per time control.
 */

const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const database = require('../db/database');
const privacyGate = require('../managers/PrivacyGate');
const friendService = require('../managers/FriendService');
const { optionalUserId } = require('../utils/optional-user');
const { verifyToken } = require('../middleware/auth');
const { CATEGORIES, PROVISIONAL_RD } = require('../managers/RatingService');
const { validateQuery } = require('../contracts/http');
const { rankingsQuerySchema } = require('../contracts/rankings');

/** @type {import('express').Router & { _clearCache: () => void, buildMe: typeof buildMe }} */
const router = /** @type {any} */ (express.Router());

router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req) => ipKeyGenerator(getClientIpFromReq(req) || ''),
}));

const CACHE_TTL_MS = 30 * 1000;
const CACHE_MAX_ENTRIES = 200;
/** @type {Map<string, { at: number, body: import('../contracts/rankings').RankingsResponse }>} */
const cache = new Map(); // key -> { at, body }

/** @param {string} key */
function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) { cache.delete(key); return null; }
  return hit.body;
}

/**
 * @param {string} key
 * @param {import('../contracts/rankings').RankingsResponse} body
 */
function cacheSet(key, body) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), body });
}

/** @param {string} scope @param {string} viewer */
function circleFor(scope, viewer) {
  if (scope === 'friends') return { userIds: [viewer, ...friendService.friendIds(viewer)] };
  if (scope === 'club') return { clubViewer: viewer };
  if (scope === 'vn') return { country: 'VN' };
  return undefined;
}

// Cache public aggregates only. A query or page never limits the weekly competition.
const weekly = new Map();
/** @param {string} category @param {string} scope @param {string[]} ids */
function changesFor(category, scope, ids) {
  const hit = weekly.get(category);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.deltas;
  const deltas = database.getRatingDeltas7(category, ids);
  if (scope === 'all') weekly.set(category, { at: Date.now(), deltas });
  return deltas;
}

router.get('/', validateQuery(rankingsQuerySchema), (req, res, next) => {
  try {
    const { category, page, limit, q, scope } = /** @type {import('../contracts/rankings').RankingsQuery} */ (/** @type {import('../contracts/http').ValidatedRequest} */ (req).validatedQuery);
    const context = req.query.context === '1';
    const restricted = scope === 'friends' || scope === 'club';
    const viewerId = restricted || context ? optionalUserId(req) : null;
    if (restricted && !viewerId) return res.status(401).json({ error: 'Cần đăng nhập.', code: 'AUTH_REQUIRED' });
    const personal = restricted || context;
    if (personal) res.set('Cache-Control', 'private, no-store');
    const key = JSON.stringify([category, page, limit, q, scope]);
    const hit = !personal && cacheGet(key);
    if (hit) return res.json(hit);

    const circle = circleFor(scope, viewerId || '');
    const { rows, total, nearby, movers, deltas: weeklyDeltas } = database.rankingPage(category, circle, q, limit,
      (page - 1) * limit, context && viewerId,
      context ? (/** @type {string[]} */ ids) => changesFor(category, scope, ids) : undefined);
    const ids = [...new Set([...rows, ...nearby, ...movers].map(r => r.user_id))];
    const deltas = weeklyDeltas ?? database.getRatingDeltas7(category, ids);
    const clubs = database.getPrimaryClubs(ids);
    const friends = context && viewerId ? new Set(circle?.userIds || friendService.friendIds(viewerId)) : null;
    /** @param {typeof rows[number]} r */
    const player = (r) => ({
      rank: r.rank,
      userId: r.user_id,
      username: r.username,
      frameTier: frameOf(r.user_id), avatarUrl: r.avatar_v ? `/api/profile/avatar/${r.user_id}.webp?v=${r.avatar_v}` : null,
      displayName: r.display_name,
      rating: Math.round(r.rating),
      games: r.games,
      provisional: r.rd > PROVISIONAL_RD,
      delta7: Math.round(deltas.get(r.user_id) || 0),
      club: clubs.get(r.user_id) || null,
      country: r.country || '',
      city: r.city || '',
      ...(friends && { canChallenge: viewerId !== r.user_id && privacyGate.allowsAudience(r.who_can_challenge, () => friends.has(r.user_id)) }),
    });
    const body = {
      category, q, scope, minGames: database.RANKING_MIN_GAMES,
      players: rows.map(player),
      ...(context && { nearby: nearby.map(player), movers: movers.map(player) }),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
    if (!personal) cacheSet(key, body);
    res.json(body);
  } catch (err) {
    return next(err);
  }
});

/**
 * Body of GET /api/rankings/me for a signed-in user (also served inside GET /api/shell).
 * @param {string | null | undefined} userId
 * @returns {import('../contracts/rankings').RankingsMeResponse}
 */
function buildMe(userId, scope = 'all') {
  const circle = userId ? circleFor(scope, userId) : undefined;
  /** @type {Record<string, import('../contracts/rankings').RankingsMeCategory>} */
  const mine = {};
  if (userId) {
    for (const category of CATEGORIES) {
      const r = database.getUserRanking(userId, category, circle);
      if (r) {
        mine[category] = {
          rank: r.rank,
          rating: Math.round(r.rating),
          games: r.games,
          provisional: r.rd > PROVISIONAL_RD,
          total: r.total ?? database.getRankingCount(category),
        };
      }
    }
  }
  const me = userId ? database.getUserById(userId) : null;
  const avatarUrl = me && me.avatar_v ? `/api/profile/avatar/${me.id}.webp?v=${me.avatar_v}` : null; // nav chip (B211 follow-up)
  return { userId: userId || null, username: me ? me.username : null, avatarUrl, frameTier: frameOf(userId), minGames: database.RANKING_MIN_GAMES, ratings: mine };
}

router.get('/me', verifyToken, (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const user = /** @type {import('../contracts/http').ValidatedRequest} */ (req).user;
    res.json(buildMe(user && user.userId, rankingsQuerySchema.parse(req.query).scope));
  } catch (err) {
    return next(err);
  }
});

// Test hook — the cache is module-level state.
router._clearCache = () => { cache.clear(); weekly.clear(); };
router.buildMe = buildMe;

module.exports = router;
