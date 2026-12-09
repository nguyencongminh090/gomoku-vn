// @ts-check
'use strict';

/**
 * challenges.js — Zod contract for `POST /api/challenges` (F584). Pure module, non-rejecting.
 *
 * ChallengeService.send owns the semantic checks (BAD_RULE / BAD_TIME / BAD_GAMES / BAD_STAKE …) and reads
 * the legacy `{rule, time, rated}` and the `{settings, games, stake}` shapes, so every key passes through.
 */

const { z } = require('zod');

/** A non-object body (missing, array, scalar) is read as `{}`, as `req.body || {}` did. */
const challengeSendBodySchema = z.preprocess(
  (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}),
  z.looseObject({ to: z.unknown().optional() }),
);

/** @typedef {z.infer<typeof challengeSendBodySchema>} ChallengeSendBody */

module.exports = { challengeSendBodySchema };
