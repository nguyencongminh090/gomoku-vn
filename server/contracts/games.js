// @ts-check
'use strict';

/**
 * games.js — Shared Zod contracts + inferred JSDoc types for `/api/games`, tournament-games and
 * `/api/presence` (F583). Pure module. Every query/body schema is non-rejecting: it reproduces the
 * pre-F583 hand-rolled coercion/fallback exactly (a malformed filter is dropped, never a 400).
 */

const { z } = require('zod');
const { clampedIntQueryParam, lenientBodyObject } = require('./common');

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TAB_RE = /^[A-Za-z0-9_-]{1,32}$/;

/** `?page=&limit=` for paginated lists: page ≥ 1, limit in [1, 50] default 20 (legacy `parseInt` without radix). */
const pageLimitFields = {
  page: clampedIntQueryParam(1, 1, undefined, { autoRadix: true }),
  limit: clampedIntQueryParam(20, 1, 50, { autoRadix: true }),
};

const pageLimitQuerySchema = z.object(pageLimitFields);

/**
 * `GET /api/games` + `/stats`. Output: `{ page, limit, filters }`; `filters` only carries the keys that
 * were valid (player trimmed ≤ 50, from/to as ISO bounds, result win|draw).
 */
const gamesQuerySchema = z
  .object({
    ...pageLimitFields,
    player: z.unknown().optional(),
    from: z.unknown().optional(),
    to: z.unknown().optional(),
    result: z.unknown().optional(),
  })
  .transform(({ page, limit, player, from, to, result }) => {
    /** @type {{ player?: string, from?: string, to?: string, result?: 'win' | 'draw' }} */
    const filters = {};
    if (typeof player === 'string' && player.trim()) filters.player = player.trim().slice(0, 50);
    if (typeof from === 'string' && ISO_DATE_RE.test(from)) filters.from = `${from}T00:00:00.000Z`;
    if (typeof to === 'string' && ISO_DATE_RE.test(to)) filters.to = `${to}T23:59:59.999Z`;
    if (result === 'win' || result === 'draw') filters.result = result;
    return { page, limit, filters };
  });

/** `POST /api/games/:id/report` body; side/reason are validated (with their CHEAT_* codes) by CheatReportService. */
const gameReportBodySchema = lenientBodyObject({
  side: z.unknown().optional(),
  reason: z.unknown().optional(),
});

/** `POST /api/presence` body: tab id (else '') and `presence` ('away' only when exactly 'away', else 'active'). */
const presenceBodySchema = lenientBodyObject({
  tab: z.unknown().optional().transform((raw) => (typeof raw === 'string' && TAB_RE.test(raw) ? raw : '')),
  presence: z.unknown().optional().transform((raw) => (raw === 'away' ? /** @type {'away'} */ ('away') : /** @type {'active'} */ ('active'))),
});

const paginationSchema = z.object({
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

const gamesListResponseSchema = z.object({
  games: z.array(z.record(z.string(), z.unknown())),
  pagination: paginationSchema,
});

/**
 * @typedef {import('zod').infer<typeof pageLimitQuerySchema>} PageLimitQuery
 * @typedef {import('zod').infer<typeof gamesQuerySchema>} GamesQuery
 * @typedef {import('zod').infer<typeof gameReportBodySchema>} GameReportBody
 * @typedef {import('zod').infer<typeof presenceBodySchema>} PresenceBody
 * @typedef {import('zod').infer<typeof gamesListResponseSchema>} GamesListResponse
 */

module.exports = {
  ISO_DATE_RE,
  TAB_RE,
  pageLimitQuerySchema,
  gamesQuerySchema,
  gameReportBodySchema,
  presenceBodySchema,
  paginationSchema,
  gamesListResponseSchema,
};
