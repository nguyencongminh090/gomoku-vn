// @ts-check
'use strict';

/**
 * dm.js — Zod contracts for `/api/dm` (F584). Pure module, non-rejecting (legacy coercion kept).
 */

const { z } = require('zod');
const { lenientBodyObject } = require('./common');

/** `?before=<id>` cursor: an integer, else `undefined` (omitted/blank/garbage must NOT become 0). */
const dmHistoryQuerySchema = z.object({
  before: z.unknown().optional().transform((raw) => {
    const n = parseInt(/** @type {any} */ (raw), 10);
    return Number.isInteger(n) ? n : undefined;
  }),
});

/** `POST /api/dm/:username {text}` — a non-string text is read as '' (service answers EMPTY_MESSAGE). */
const dmSendBodySchema = lenientBodyObject({
  text: z.unknown().optional().transform((raw) => (typeof raw === 'string' ? raw : '')),
});

/**
 * @typedef {z.infer<typeof dmHistoryQuerySchema>} DmHistoryQuery
 * @typedef {z.infer<typeof dmSendBodySchema>} DmSendBody
 */

module.exports = { dmHistoryQuerySchema, dmSendBodySchema };
