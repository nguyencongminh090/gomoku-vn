// @ts-check
'use strict';

/**
 * chat.js — Zod contracts + inferred JSDoc types for the chat sockets (F582).
 *
 *   chat:message           { cid?, text? }
 *   room:react             { kind? }
 *   private_message:send   { toUserId?, text? }   (DM; the handler keeps MISSING_RECIPIENT etc.)
 *
 * Lenient by design (see common-game.js): the chat managers sanitise/escape `text` on the wire and own
 * the error codes, so no payload accepted before F582 is rejected here.
 */

const { lenientObject } = require('./common-game');

const chatMessageSchema = lenientObject(['cid', 'text']);
const roomReactSchema = lenientObject(['kind']);
const privateMessageSendSchema = lenientObject(['toUserId', 'text']);

/**
 * @typedef {import('zod').infer<typeof chatMessageSchema>} ChatMessagePayload
 * @typedef {import('zod').infer<typeof roomReactSchema>} RoomReactPayload
 * @typedef {import('zod').infer<typeof privateMessageSendSchema>} PrivateMessageSendPayload
 */

module.exports = { chatMessageSchema, roomReactSchema, privateMessageSendSchema };
