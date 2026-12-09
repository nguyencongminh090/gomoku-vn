// @ts-check
'use strict';

/**
 * clubs.js — Zod contracts for `/api/clubs` (F585). Pure module, non-rejecting: reproduces the route's old
 * inline coercion (`parseInt || default`, `req.body || {}`); ClubService still owns the business validation.
 * Raw binary avatar/banner uploads are not JSON and have no schema.
 */

const { z } = require('zod');
const { clampedIntQueryParam, lenientBodyObject, passthroughBodySchema, rawField } = require('./common');

/** `GET /api/clubs?q=&page=&limit=&category=` — `category` is left raw (route checks it against CATEGORIES). */
const clubListQuerySchema = z.object({
  page: clampedIntQueryParam(1, 1),
  limit: clampedIntQueryParam(20, 1, 50),
  q: z.unknown().optional().transform((raw) => (typeof raw === 'string' ? raw.trim().slice(0, 30) : '')),
  category: rawField(),
});

/** Create / edit / moderation / poll / event bodies: ClubService validates each field. */
const clubObjectBodySchema = passthroughBodySchema;

/** `PUT .../members/:username/role {role}` */
const clubRoleBodySchema = lenientBodyObject({ role: rawField() });

/** `POST|PATCH .../messages {text}` — non-string text is left for the service to reject. */
const clubTextBodySchema = lenientBodyObject({ text: rawField() });

/** `POST .../messages/:id/report {reason}` */
const clubReportBodySchema = lenientBodyObject({ reason: rawField() });

/** `POST .../messages/:id/vote {option}` — a missing option is `NaN` (the service rejects it), `null` = retract. */
const clubVoteBodySchema = lenientBodyObject({
  option: z.unknown().optional().transform((raw) => (raw === undefined ? NaN : raw)),
});

/**
 * @typedef {z.infer<typeof clubListQuerySchema>} ClubListQuery
 * @typedef {z.infer<typeof clubRoleBodySchema>} ClubRoleBody
 * @typedef {z.infer<typeof clubTextBodySchema>} ClubTextBody
 * @typedef {z.infer<typeof clubReportBodySchema>} ClubReportBody
 * @typedef {z.infer<typeof clubVoteBodySchema>} ClubVoteBody
 */

module.exports = {
  clubListQuerySchema,
  clubObjectBodySchema,
  clubRoleBodySchema,
  clubTextBodySchema,
  clubReportBodySchema,
  clubVoteBodySchema,
};
