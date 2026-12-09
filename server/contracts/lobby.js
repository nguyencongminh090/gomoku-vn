// @ts-check
'use strict';

/**
 * lobby.js — Contracts for LobbyHandler socket events (F581).
 *   lobby:subscribe / lobby:unsubscribe / lobby:online_query / lobby:rooms_query / room:create / room:join
 *
 * Lenient by design: every payload accepted before is still accepted with the same meaning
 * (null/primitive/array → `{}`; wrong-typed optional fields → their old fallback). Pure module.
 */

const { z } = require('zod');
const { anyPayload, lenientObject, rawField, stringField } = require('./common-lobby');

const lobbySubscribeSchema = lenientObject({ rule: stringField() });
const lobbyUnsubscribeSchema = anyPayload;

const lobbyOnlineQuerySchema = lenientObject({
  q: stringField(),
  rule: stringField(),
  offset: rawField(), // parseInt'd by queryOnlineUsers
  ids: z.unknown().optional().transform((v) => (Array.isArray(v) ? /** @type {unknown[]} */ (v) : undefined)),
});

const lobbyRoomsQuerySchema = lenientObject({
  rule: stringField(),
  sort: stringField(),
  offset: rawField(), // parseInt'd by queryLobbyRooms
});

const roomCreateSchema = lenientObject({
  settings: z.unknown().optional().transform((v) => v || {}),
});

const roomJoinSchema = lenientObject({ roomId: rawField() });

/**
 * @typedef {import('zod').infer<typeof lobbySubscribeSchema>} LobbySubscribePayload
 * @typedef {import('zod').infer<typeof lobbyOnlineQuerySchema>} LobbyOnlineQueryPayload
 * @typedef {import('zod').infer<typeof lobbyRoomsQuerySchema>} LobbyRoomsQueryPayload
 * @typedef {import('zod').infer<typeof roomCreateSchema>} RoomCreatePayload
 * @typedef {import('zod').infer<typeof roomJoinSchema>} RoomJoinPayload
 */

module.exports = {
  lobbySubscribeSchema,
  lobbyUnsubscribeSchema,
  lobbyOnlineQuerySchema,
  lobbyRoomsQuerySchema,
  roomCreateSchema,
  roomJoinSchema,
};
