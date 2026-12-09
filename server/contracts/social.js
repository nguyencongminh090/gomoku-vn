// @ts-check
'use strict';

/**
 * social.js — Zod contracts for `/api/friends`, `/api/notifications`, `/api/room-invites` (F584).
 *
 * Pure module. Every schema is non-rejecting: it reproduces the coercion the routes did inline, and the
 * services keep their own tested 400 codes (`BAD_REQUEST`, …) for semantic checks.
 */

const { z } = require('zod');
const { lenientBodyObject } = require('./common');

/** `GET /api/friends/search?q=` — raw value goes to FriendService.search, which does String/trim/slice. */
const friendSearchQuerySchema = z.object({ q: z.unknown().optional() });

/** `POST /api/notifications/read {id?}` — id is an integer, else null (= mark all). */
const notificationReadBodySchema = lenientBodyObject({
  id: z.unknown().optional().transform((raw) => (Number.isInteger(raw) ? /** @type {number} */ (raw) : null)),
});

/** `POST /api/room-invites {to, roomId}` — RoomInviteService.send rejects non-strings with BAD_REQUEST. */
const roomInviteSendBodySchema = lenientBodyObject({
  to: z.unknown().optional(),
  roomId: z.unknown().optional(),
});

/**
 * @typedef {z.infer<typeof friendSearchQuerySchema>} FriendSearchQuery
 * @typedef {z.infer<typeof notificationReadBodySchema>} NotificationReadBody
 * @typedef {z.infer<typeof roomInviteSendBodySchema>} RoomInviteSendBody
 */

module.exports = { friendSearchQuerySchema, notificationReadBodySchema, roomInviteSendBodySchema };
