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
const { anyPayload, lenientObject, rawField } = require('./common-lobby');

const roomLeaveSchema = z.strictObject({}).optional();
const roomDetachSchema = z.strictObject({}).optional();

// F586: the SPA changed route; same allowlist as the handshake `page` (server/socket/attachments.js PAGES).
const pageSetSchema = z.strictObject({ page: z.enum(['lobby', 'room', 'tournament', 'tmatch']) });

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

// ── F581: remaining RoomHandler events (lenient; reproduce the pre-Zod coercion) ──────────────────
const roomSitSchema = lenientObject({
  slot: z.unknown().optional().transform((v) => parseInt(String(v), 10)), // NaN → INVALID_SEAT in RoomManager
});
const roomStandSchema = anyPayload;
const roomReadySchema = anyPayload;
const roomPresenceSchema = lenientObject({
  presence: z.unknown().optional().transform((v) => (v === 'away' ? /** @type {'away'} */ ('away') : /** @type {'active'} */ ('active'))),
});
const roomSettingsSchema = lenientObject({
  settings: z.unknown().optional().transform((v) => v || {}),
});
const roomKickSchema = lenientObject({ userId: rawField() }); // falsy → MISSING_USER_INFO in the handler

/**
 * @typedef {import('zod').infer<typeof roomSitSchema>} RoomSitPayload
 * @typedef {import('zod').infer<typeof roomPresenceSchema>} RoomPresencePayload
 * @typedef {import('zod').infer<typeof roomSettingsSchema>} RoomSettingsPayload
 * @typedef {import('zod').infer<typeof roomKickSchema>} RoomKickPayload
 */

module.exports = {
  roomLeaveSchema,
  roomDetachSchema,
  pageSetSchema,
  roomTakeControlSchema,
  roomTakeControlAckSchema,
  roomSitSchema,
  roomStandSchema,
  roomReadySchema,
  roomPresenceSchema,
  roomSettingsSchema,
  roomKickSchema,
};

