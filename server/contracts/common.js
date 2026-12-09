// @ts-check
'use strict';

/**
 * common.js — Zod building blocks shared by the REST contracts (F579/F583).
 *
 * Pure module (no Express/DB imports) so the v2 SPA can import it directly.
 */

const { z } = require('zod');

/**
 * `parseInt(raw, 10) || fallback`, then clamped: the exact arithmetic the routes used before Zod.
 * Any input is accepted (`'2abc'` → 2, `'abc'` → fallback, `['2','3']` → 2), never a 400.
 * `.optional()` is required: in Zod 4 an absent key fails a bare `z.unknown()` field with `nonoptional`.
 *
 * @param {number} fallback
 * @param {number} min
 * @param {number} [max]
 * @param {{ autoRadix?: boolean }} [opts] `autoRadix` = legacy `parseInt(raw)` with no radix
 *   (`'0x10'` → 16), kept by the routes that never passed one.
 */
function clampedIntQueryParam(fallback, min, max, opts) {
  const radix = opts && opts.autoRadix ? undefined : 10;
  return z.unknown().optional().transform((raw) => {
    const floored = Math.max(min, parseInt(/** @type {any} */ (raw), radix) || fallback);
    return max === undefined ? floored : Math.min(max, floored);
  });
}

/**
 * Object body that never rejects on shape: a non-object body (missing, array, scalar) is read as `{}`,
 * as the routes did with `req.body || {}` / destructuring. Unknown keys are dropped.
 *
 * @template {import('zod').ZodRawShape} Shape
 * @param {Shape} shape
 */
function lenientBodyObject(shape) {
  return z.preprocess(
    (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}),
    z.object(shape),
  );
}

/**
 * Pass-through object body for endpoints whose service validates every field itself (F585): a non-object body
 * is read as `{}` (what `req.body || {}` gave), all keys are kept untouched.
 */
const passthroughBodySchema = z.preprocess(
  (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}),
  z.looseObject({}),
);

/** A body field copied through unchanged (absent → `undefined`), as `(req.body || {}).field` did. */
const rawField = () => z.unknown().optional();

module.exports = { clampedIntQueryParam, lenientBodyObject, passthroughBodySchema, rawField };
