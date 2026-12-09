// @ts-check
'use strict';

/**
  * common-lobby.js — Shared building blocks for lenient socket payload contracts (F581).
 *
 * These contracts reproduce the hand-rolled coercion the handlers did before Zod (`payload && typeof
 * payload === 'object' ? payload : {}`, string-or-undefined, `=== true`, `parseInt`): they NORMALISE,
 * they never reject a payload that was accepted before (F579 lesson). Pure module (no Node/Socket.io).
 */

const { z } = require('zod');

/** Anything at all is accepted (events whose payload is ignored: `room:stand`, `lobby:unsubscribe`, ...). */
const anyPayload = z.unknown();

/** A non-object payload (null, primitive, array) behaves as `{}`, like the legacy `payload && typeof === 'object'` guard. */
const asRecord = (/** @type {unknown} */ v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * Object payload that never fails: non-objects collapse to `{}`, unknown keys pass through.
 * @template {import('zod').ZodRawShape} S
 * @param {S} shape
 */
const lenientObject = (shape) => z.unknown().transform(asRecord).pipe(z.looseObject(shape));

/** Field kept as-is (absent allowed; Zod 4 needs `.optional()` for absent keys). */
const rawField = () => z.unknown().optional();

/** `typeof v === 'string' ? v : undefined`. */
const stringField = () => z.unknown().optional().transform((v) => (typeof v === 'string' ? v : undefined));

/** `v === true`. */
const trueField = () => z.unknown().optional().transform((v) => v === true);

module.exports = { anyPayload, asRecord, lenientObject, rawField, stringField, trueField };
