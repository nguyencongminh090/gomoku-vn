// @ts-check
'use strict';

/**
 * room.js — Shared Zod contracts + inferred JSDoc types for RoomHandler lifecycle events (F579).
 *
 * Slice 1 covers F572/F573 attachment & control events handled in RoomHandler.js:
 *   - `room:leave`        — explicit room exit (no payload or empty object)
 *   - `room:detach`       — page left the room, socket lives on (no payload or empty object)
 *   - `room:take_control` — view-only tab claims control ({ roomId? } + optional ack)
 *
 * Pure module (no Socket.io/Node-only imports) so the v2 SPA can import it directly.
 */

const { z } = require('zod');

const roomLeaveSchema = z.strictObject({}).optional();
const roomDetachSchema = z.strictObject({}).optional();

const roomTakeControlSchema = z
  .strictObject({
    roomId: z.string().optional(),
  })
  .optional()
  .transform((payload) => payload || {});

const roomTakeControlAckSchema = z.union([
  z.object({ ok: z.literal(true), roomId: z.string() }),
  z.object({ ok: z.literal(false), code: z.enum(['NO_ACTIVE_GAME', 'NOT_CONTROLLING_TAB']) }),
  z.object({ ok: z.literal(false), error: z.literal('bad_payload') }),
]);

/**
 * @typedef {import('zod').infer<typeof roomLeaveSchema>} RoomLeavePayload
 * @typedef {import('zod').infer<typeof roomDetachSchema>} RoomDetachPayload
 * @typedef {import('zod').infer<typeof roomTakeControlSchema>} RoomTakeControlPayload
 * @typedef {import('zod').infer<typeof roomTakeControlAckSchema>} RoomTakeControlAck
 */

module.exports = {
  roomLeaveSchema,
  roomDetachSchema,
  roomTakeControlSchema,
  roomTakeControlAckSchema,
};
