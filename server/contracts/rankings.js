// @ts-check
'use strict';

/**
 * rankings.js — Shared Zod contracts + inferred JSDoc types for `/api/rankings` (F579).
 *
 * Pure module (no Express/DB/Node-only imports) so the v2 SPA can import it directly.
 */

const { z } = require('zod');
const { WINNING_RULES } = require('../managers/rules');

/** @type {readonly ['freestyle', 'standard', 'caro', 'renju']} */
const RANKING_CATEGORIES = /** @type {any} */ (WINNING_RULES);

const rankingCategorySchema = z.enum(RANKING_CATEGORIES);
const rankingsScopeSchema = z.enum(['all', 'vn', 'friends', 'club']);

/**
 * `parseInt(raw, 10) || fallback`, then clamped: the exact pre-F579 route arithmetic.
 * Any input is accepted (`'2abc'` → 2, `'abc'` → fallback, `['2','3']` → 2), never a 400.
 * `.optional()` is required: in Zod 4 an absent key fails a bare `z.unknown()` field with `nonoptional`.
 *
 * @param {number} fallback
 * @param {number} min
 * @param {number} [max]
 */
function clampedIntQueryParam(fallback, min, max) {
  return z.unknown().optional().transform((raw) => {
    const floored = Math.max(min, parseInt(/** @type {any} */ (raw), 10) || fallback);
    return max === undefined ? floored : Math.min(max, floored);
  });
}

/**
 * Query contract for `GET /api/rankings`.
 *
 * Never rejects: every field reproduces the route's pre-F579 fallback/clamp exactly, so no query
 * accepted before F579 now fails (F579 Don't):
 *   - `category` not a known rule string (incl. arrays) → `WINNING_RULES[0]` ('freestyle')
 *   - `scope` not a known scope string (incl. arrays) → 'all'
 *   - `page` = `max(1, parseInt || 1)`; `limit` = `min(100, max(1, parseInt || 50))`
 *   - `q` = trimmed, sliced to 30 chars when a string, else ''
 */
const rankingsQuerySchema = z.object({
  category: z.unknown().optional().transform((raw) => {
    const parsed = rankingCategorySchema.safeParse(raw);
    return parsed.success ? parsed.data : RANKING_CATEGORIES[0];
  }),
  page: clampedIntQueryParam(1, 1),
  limit: clampedIntQueryParam(50, 1, 100),
  q: z.unknown().optional().transform((raw) => (typeof raw === 'string' ? raw.trim().slice(0, 30) : '')),
  scope: z.unknown().optional().transform((raw) => {
    const parsed = rankingsScopeSchema.safeParse(raw);
    return parsed.success ? parsed.data : /** @type {'all'} */ ('all');
  }),
});

const rankingClubSchema = z.object({
  slug: z.string(),
  name: z.string(),
});

const rankingPlayerSchema = z.object({
  rank: z.number().int(),
  userId: z.string(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  displayName: z.string(),
  rating: z.number(),
  games: z.number().int(),
  provisional: z.boolean(),
  delta7: z.number(),
  club: rankingClubSchema.nullable(),
  country: z.string(),
  city: z.string(),
});

const rankingsResponseSchema = z.object({
  category: rankingCategorySchema,
  q: z.string(),
  scope: rankingsScopeSchema,
  minGames: z.number().int(),
  players: z.array(rankingPlayerSchema),
  pagination: z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
});

const rankingsMeCategorySchema = z.object({
  rank: z.number().int().nullable(),
  rating: z.number(),
  games: z.number().int(),
  provisional: z.boolean(),
  total: z.number().int(),
});

const rankingsMeResponseSchema = z.object({
  userId: z.string().nullable(),
  username: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  minGames: z.number().int(),
  ratings: z.record(z.string(), rankingsMeCategorySchema),
});

/**
 * @typedef {import('zod').infer<typeof rankingCategorySchema>} RankingCategory
 * @typedef {import('zod').infer<typeof rankingsScopeSchema>} RankingsScope
 * @typedef {import('zod').infer<typeof rankingsQuerySchema>} RankingsQuery
 * @typedef {import('zod').infer<typeof rankingPlayerSchema>} RankingPlayer
 * @typedef {import('zod').infer<typeof rankingsResponseSchema>} RankingsResponse
 * @typedef {import('zod').infer<typeof rankingsMeCategorySchema>} RankingsMeCategory
 * @typedef {import('zod').infer<typeof rankingsMeResponseSchema>} RankingsMeResponse
 */

module.exports = {
  RANKING_CATEGORIES,
  rankingCategorySchema,
  rankingsScopeSchema,
  rankingsQuerySchema,
  rankingClubSchema,
  rankingPlayerSchema,
  rankingsResponseSchema,
  rankingsMeCategorySchema,
  rankingsMeResponseSchema,
};
