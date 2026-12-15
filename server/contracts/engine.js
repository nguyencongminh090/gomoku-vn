// @ts-check
'use strict';

/**
 * engine.js — Zod contracts + inferred JSDoc types for the client-hosted engine sockets (F582, #405).
 *
 * Lenient: the lease/ownership check, size caps, rate limits and strike accounting stay in
 * EngineHandler/ClientWasmTransport (they drive strikes + wire error codes), so a payload accepted
 * before F582 is never rejected here. A non-object payload normalises to all-undefined fields, which the
 * handler already ignores (no lease owned) — identical to the pre-F582 behaviour.
 */

const { lenientObject } = require('./common-game');

const engineRequestSchema = lenientObject(['purpose', 'gameId', 'variant', 'takeover', 'mode', 'preset', 'source']);
const engineReadySchema = lenientObject(['leaseId', 'info']);
const engineEventSchema = lenientObject(['leaseId', 'jobId', 'events']);
const engineDoneSchema = lenientObject(['leaseId', 'jobId', 'coord', 'finalStats']);
const engineErrorSchema = lenientObject(['leaseId', 'jobId', 'code']);

/**
 * @typedef {import('zod').infer<typeof engineRequestSchema>} EngineRequestPayload
 * @typedef {import('zod').infer<typeof engineReadySchema>} EngineReadyPayload
 * @typedef {import('zod').infer<typeof engineEventSchema>} EngineEventPayload
 * @typedef {import('zod').infer<typeof engineDoneSchema>} EngineDonePayload
 * @typedef {import('zod').infer<typeof engineErrorSchema>} EngineErrorPayload
 */

module.exports = {
  engineRequestSchema, engineReadySchema, engineEventSchema, engineDoneSchema, engineErrorSchema,
};
