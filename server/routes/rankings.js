// @ts-check
'use strict';

/**
 * rankings.js — REST API for the leaderboards (#176).
 *
 * GET /api/rankings?category=&page=&limit=&q=  — public, paginated, cached ~30 s; q = name search
 *                                                (rows keep their true rank), rows carry delta7 + club
 *   scope=vn      → only members whose country is VN (public, cached like `all`; `q` is ignored)
 *   scope=friends → only the caller's friends + the caller (private, never cached; 401 when logged out)
 *   scope=club    → only members of the caller's clubs (private like friends; no club → empty list)
 * GET /api/rankings/me                      — the caller's rank in every category
 *
 * Categories are RatingService.CATEGORIES (the winning rule); ratings are
 * per rule, not per time control.
 */

const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const database = require('../db/database');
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

router.get('/', validateQuery(rankingsQuerySchema), (req, res, next) => {
  try {
    const { category, page, limit, q, scope } = /** @type {import('../contracts/rankings').RankingsQuery} */ (/** @type {import('../contracts/http').ValidatedRequest} */ (req).validatedQuery);
    const friendsScope = scope === 'friends';
    const countryScope = scope === 'vn' ? 'VN' : null;
    const clubScope = scope === 'club';
    const privateScope = friendsScope || clubScope;
    const viewerId = privateScope ? optionalUserId(req) : null;
    if (privateScope && !viewerId) return res.status(401).json({ error: 'Cần đăng nhập.', code: 'AUTH_REQUIRED' });
    const key = `${category}:${page}:${limit}:${q}:${countryScope || ''}`;

    let body = privateScope ? null : cacheGet(key);
    if (!body) {
      const offset = (page - 1) * limit;
      const circle = friendsScope ? [viewerId, ...friendService.friendIds(viewerId)] : null;
      let total;
      let rows;
      if (countryScope) {
        total = database.countRankingsByCountry(category, countryScope);
        rows = database.getRankingsByCountry(category, countryScope, limit, offset).map((r, i) => ({ ...r, rank: offset + i + 1 }));
      } else if (clubScope) {
        total = database.countRankingsInMyClubs(category, viewerId);
        rows = database.getRankingsInMyClubs(category, viewerId, limit, offset).map((r, i) => ({ ...r, rank: offset + i + 1 }));
      } else if (friendsScope) {
        total = database.countRankingsAmong(category, circle);
        rows = database.getRankingsAmong(category, circle, limit, offset).map((r, i) => ({ ...r, rank: offset + i + 1 }));
      } else {
        total = q ? database.countSearchRankings(category, q) : database.getRankingCount(category);
        rows = q
          ? database.searchRankings(category, q, limit, offset)
          : database.getRankings(category, limit, offset).map((r, i) => ({ ...r, rank: offset + i + 1 }));
      }
      const ids = rows.map((r) => r.user_id);
      const deltas = database.getRatingDeltas7(category, ids);
      const clubs = database.getPrimaryClubs(ids);
      const players = rows.map((r) => ({
        rank: r.rank,
        userId: r.user_id,
        username: r.username,
        avatarUrl: r.avatar_v ? `/api/profile/avatar/${r.user_id}.webp?v=${r.avatar_v}` : null,
        displayName: r.display_name,
        rating: Math.round(r.rating),
        games: r.games,
        provisional: r.rd > PROVISIONAL_RD,
        delta7: Math.round(deltas.get(r.user_id) || 0),
        club: clubs.get(r.user_id) || null,
        country: r.country || '',
        city: r.city || '',
      }));
      body = {
        category,
        q,
        scope,
        minGames: database.RANKING_MIN_GAMES,
        players,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
      if (!privateScope) cacheSet(key, body);
    }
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
function buildMe(userId) {
  /** @type {Record<string, import('../contracts/rankings').RankingsMeCategory>} */
  const mine = {};
  if (userId) {
    for (const category of CATEGORIES) {
      const r = database.getUserRanking(userId, category);
      if (r) {
        mine[category] = {
          rank: r.rank,
          rating: Math.round(r.rating),
          games: r.games,
          provisional: r.rd > PROVISIONAL_RD,
          total: database.getRankingCount(category),
        };
      }
    }
  }
  const me = userId ? database.getUserById(userId) : null;
  const avatarUrl = me && me.avatar_v ? `/api/profile/avatar/${me.id}.webp?v=${me.avatar_v}` : null; // nav chip (B211 follow-up)
  return { userId: userId || null, username: me ? me.username : null, avatarUrl, minGames: database.RANKING_MIN_GAMES, ratings: mine };
}

router.get('/me', verifyToken, (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const user = /** @type {import('../contracts/http').ValidatedRequest} */ (req).user;
    res.json(buildMe(user && user.userId));
  } catch (err) {
    return next(err);
  }
});

// Test hook — the cache is module-level state.
router._clearCache = () => cache.clear();
router.buildMe = buildMe;

module.exports = router;
