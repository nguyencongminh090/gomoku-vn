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
 * Query-string integer param using `z.coerce.number()` with exact default + clamp behaviour:
 *   - omitted / blank string → `fallback`
 *   - finite numeric string/number → truncated integer; `0` → `fallback`, else clamped to `[min, max]`
 *   - non-numeric strings, Infinity, arrays, objects, booleans → validation error (400)
 *
 * @param {number} fallback
 * @param {number} min
 * @param {number} [max]
 */
function clampedIntQueryParam(fallback, min, max) {
  return z
    .preprocess(
      (raw) => {
        if (raw === undefined) return undefined;
        if (typeof raw === 'string') return raw.trim() === '' ? undefined : raw;
        if (typeof raw === 'number') return raw;
        return NaN;
      },
      z.coerce.number().finite().optional(),
    )
    .transform((num) => {
      if (num === undefined) return fallback;
      const n = Math.trunc(num);
      if (n === 0) return fallback;
      const floored = Math.max(min, n);
      return max === undefined ? floored : Math.min(max, floored);
    });
}

/**
 * Query contract for `GET /api/rankings`.
 *
 * Preserves existing fallback/clamp semantics:
 *   - unknown `category` string → `WINNING_RULES[0]` ('freestyle')
 *   - unknown `scope` string → 'all'
 *   - `page` default 1, clamped >= 1
 *   - `limit` default 50, 0 → 50, clamped [1, 100]
 *   - `q` default '', trimmed and sliced to 30 chars
 * Rejects non-numeric `page`/`limit` and non-string/duplicate-array params with 400.
 */
const rankingsQuerySchema = z.object({
  category: z
    .string()
    .optional()
    .transform((raw) => {
      const parsed = rankingCategorySchema.safeParse(raw);
      return parsed.success ? parsed.data : RANKING_CATEGORIES[0];
    }),
  page: clampedIntQueryParam(1, 1),
  limit: clampedIntQueryParam(50, 1, 100),
  q: z
    .string()
    .optional()
    .transform((raw) => (raw ? raw.trim().slice(0, 30) : '')),
  scope: z
    .string()
    .optional()
    .transform((raw) => {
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
