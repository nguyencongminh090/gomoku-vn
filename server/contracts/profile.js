// @ts-check
'use strict';

/**
 * profile.js — Shared Zod contracts + inferred JSDoc types for `/api/profile` JSON body + query (F583).
 *
 * Pure module. NOT used for `POST /avatar` (raw binary body, never JSON). Every query schema is
 * non-rejecting (same coercion/fallback as the pre-F583 route code); `PUT /` keeps its per-field codes.
 */

const { z } = require('zod');
const { clampedIntQueryParam, lenientBodyObject } = require('./common');
const { rankingCategorySchema, RANKING_CATEGORIES } = require('./rankings');

const BIO_MAX = 280;
const CITY_MAX = 40;
const SKINS = /** @type {const} */ (['arena', 'zen', 'bento']);
const AUDIENCES = /** @type {const} */ (['everyone', 'friends', 'nobody']);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Per-field 400 responses of PUT /api/profile; key order of `profileUpdateBodySchema` = check order. */
const PROFILE_UPDATE_ERRORS = {
  bio: { error: `Giới thiệu tối đa ${BIO_MAX} ký tự.`, code: 'BIO_INVALID' },
  uiSkin: { error: 'Giao diện không hợp lệ.', code: 'SKIN_INVALID' },
  hideHistory: { error: 'Giá trị không hợp lệ.', code: 'PRIVACY_INVALID' },
  hideBio: { error: 'Giá trị không hợp lệ.', code: 'PRIVACY_INVALID' },
  country: { error: 'Quốc gia không hợp lệ.', code: 'COUNTRY_INVALID' },
  city: { error: `Thành phố tối đa ${CITY_MAX} ký tự.`, code: 'CITY_INVALID' },
  whoCanDm: { error: 'Giá trị không hợp lệ.', code: 'AUDIENCE_INVALID' },
  whoCanChallenge: { error: 'Giá trị không hợp lệ.', code: 'AUDIENCE_INVALID' },
  whoCanFriend: { error: 'Giá trị không hợp lệ.', code: 'AUDIENCE_INVALID' },
  hideOnline: { error: 'Giá trị không hợp lệ.', code: 'PRIVACY_INVALID' },
};

const audienceSchema = z.enum(AUDIENCES);

// Every field optional (absent = untouched); `null`/wrong type fails exactly as the old `!== undefined` checks did.
const profileUpdateBodySchema = lenientBodyObject({
  bio: z.string().max(BIO_MAX).optional(),
  uiSkin: z.enum(SKINS).optional(),
  hideHistory: z.boolean().optional(),
  hideBio: z.boolean().optional(),
  country: z.string().regex(/^([A-Z]{2})?$/).optional(),
  // eslint-disable-next-line no-control-regex
  city: z.string().refine((c) => c.trim().length <= CITY_MAX && !/[\u0000-\u001f<>]/.test(c)).optional(),
  whoCanDm: audienceSchema.optional(),
  whoCanChallenge: audienceSchema.optional(),
  whoCanFriend: audienceSchema.optional(),
  hideOnline: z.boolean().optional(),
});

/** `?page=` for the history lists: `max(1, parseInt(raw, 10) || 1)`. */
const profilePageQuerySchema = z.object({ page: clampedIntQueryParam(1, 1) });

const optionalSlicedString = (/** @type {number} */ max) =>
  z.unknown().optional().transform((raw) => (typeof raw === 'string' ? raw.slice(0, max) : undefined));

/**
 * Query of `/:username/opponents/days` and `/:username/games`:
 *   page — as above; tz — minutes clamped to [-720, 840], NaN → 0
 *   vs — username (≤ 40) / guest — guest name (≤ 80); non-strings → undefined (empty string is kept)
 *   day — raw string when non-empty (the route still checks DAY_RE after its 404/403 gates → DAY_INVALID)
 */
const profileHistoryQuerySchema = z.object({
  page: clampedIntQueryParam(1, 1),
  tz: z.unknown().optional().transform((raw) => {
    const n = parseInt(/** @type {any} */ (raw), 10);
    return Number.isFinite(n) ? Math.max(-720, Math.min(840, n)) : 0;
  }),
  vs: optionalSlicedString(40),
  guest: optionalSlicedString(80),
  day: z.unknown().optional().transform((raw) => (typeof raw === 'string' && raw !== '' ? raw : null)),
});

/** `?category=&days=` for rating-history: unknown category → first rule; days clamped to [7, 365], default 90. */
const ratingHistoryQuerySchema = z.object({
  category: z.unknown().optional().transform((raw) => {
    const parsed = rankingCategorySchema.safeParse(raw);
    return parsed.success ? parsed.data : RANKING_CATEGORIES[0];
  }),
  days: clampedIntQueryParam(90, 7, 365),
});

const profileOkResponseSchema = z.object({ ok: z.literal(true) });

/**
 * @typedef {import('zod').infer<typeof profileUpdateBodySchema>} ProfileUpdateBody
 * @typedef {import('zod').infer<typeof profilePageQuerySchema>} ProfilePageQuery
 * @typedef {import('zod').infer<typeof profileHistoryQuerySchema>} ProfileHistoryQuery
 * @typedef {import('zod').infer<typeof ratingHistoryQuerySchema>} RatingHistoryQuery
 * @typedef {import('zod').infer<typeof profileOkResponseSchema>} ProfileOkResponse
 */

module.exports = {
  BIO_MAX,
  CITY_MAX,
  SKINS,
  AUDIENCES,
  DAY_RE,
  PROFILE_UPDATE_ERRORS,
  profileUpdateBodySchema,
  profilePageQuerySchema,
  profileHistoryQuerySchema,
  ratingHistoryQuerySchema,
  profileOkResponseSchema,
};
