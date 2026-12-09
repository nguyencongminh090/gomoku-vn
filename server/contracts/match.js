// @ts-check
'use strict';

/**
 * match.js — Contracts for MatchHandler (quick match) and home-feed socket events (F581).
 * Lenient: reproduces the legacy `String(x || '')` / `=== true` coercion, never rejects. Pure module.
 */

const { z } = require('zod');
const { anyPayload, lenientObject, trueField } = require('./common-lobby');

const strOrEmpty = () => z.unknown().optional().transform((v) => String(v || ''));

const matchJoinSchema = lenientObject({
  rule: strOrEmpty(),
  time: strOrEmpty(),
  rated: trueField(),
  wall: trueField(),
  portal: trueField(),
});
const matchLeaveSchema = anyPayload;
const homeSubscribeSchema = anyPayload;
const homeUnsubscribeSchema = anyPayload;

/** @typedef {import('zod').infer<typeof matchJoinSchema>} MatchJoinPayload */

module.exports = { matchJoinSchema, matchLeaveSchema, homeSubscribeSchema, homeUnsubscribeSchema };
