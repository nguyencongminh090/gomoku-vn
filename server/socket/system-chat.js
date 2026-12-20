// @ts-check
'use strict';

/**
 * system-chat.js — the only place that sends a system line to a room's chat.
 *
 * The server sends a code + vars, never a sentence: the wording lives in the client dictionary (`sys.<code>`).
 * House syntax for every line, vi and en (client-v2/src/shared/js/i18n.js):
 *   person:  `{name} <verb> (<detail>)`   "An rời phòng (xử thua)"
 *   subject: `<Subject>: <value> (<detail>)`   "Kết quả: hoà (đầy bàn)"
 * Name the player, never "Black"/"White": the Paper skin draws X and O.
 * One short clause; no final period, "!" or "...". One event = one line. Not announced: a reconnect, a request
 * (draw / undo / time) that already shows as a toast, anything the board or the seats already show.
 */

/** Every system code. Adding one needs a vi + en `sys.<code>` key (error-codes-i18n-consistency.test.js). */
const SYS = Object.freeze({
  // Room
  ROOM_PLAYER_JOINED: 'ROOM_PLAYER_JOINED',
  ROOM_PLAYER_LEFT: 'ROOM_PLAYER_LEFT',
  ROOM_PLAYER_LEFT_FORFEIT: 'ROOM_PLAYER_LEFT_FORFEIT',
  ROOM_PLAYER_KICKED: 'ROOM_PLAYER_KICKED',
  ROOM_NEW_HOST: 'ROOM_NEW_HOST',
  ROOM_SETTINGS_CHANGED: 'ROOM_SETTINGS_CHANGED',
  READY_MISS_RETRY: 'READY_MISS_RETRY',
  READY_MISS_KICKED: 'READY_MISS_KICKED',
  // Start, opening
  GAME_STARTED: 'GAME_STARTED',
  SWAP2_PLACED_OPENING: 'SWAP2_PLACED_OPENING',
  RENJU_OPENING_START: 'RENJU_OPENING_START',
  SWAP2_OPENING_DONE: 'SWAP2_OPENING_DONE',
  GAME_OPENING_INDIRECT: 'GAME_OPENING_INDIRECT',
  GAME_OPENING_DIRECT: 'GAME_OPENING_DIRECT',
  GAME_OPENING_FREE: 'GAME_OPENING_FREE',
  // Answers to a request, time
  GAME_DRAW_DECLINED: 'GAME_DRAW_DECLINED',
  GAME_UNDO_DECLINED: 'GAME_UNDO_DECLINED',
  GAME_TIME_DECLINED: 'GAME_TIME_DECLINED',
  GAME_TIME_ACCEPTED: 'GAME_TIME_ACCEPTED',
  GAME_TIME_AUTO_BONUS: 'GAME_TIME_AUTO_BONUS',
  // Result
  GAME_RESIGNED: 'GAME_RESIGNED',
  GAME_TIMED_OUT: 'GAME_TIMED_OUT',
  GAME_FORBIDDEN_OVERLINE: 'GAME_FORBIDDEN_OVERLINE',
  GAME_FORBIDDEN_DOUBLE_THREE: 'GAME_FORBIDDEN_DOUBLE_THREE',
  GAME_FORBIDDEN_DOUBLE_FOUR: 'GAME_FORBIDDEN_DOUBLE_FOUR',
  GAME_DRAW_AGREED: 'GAME_DRAW_AGREED',
  GAME_DRAW_BOARD_FULL: 'GAME_DRAW_BOARD_FULL',
  PLAYER_ABANDONED: 'PLAYER_ABANDONED',
  PLAYER_DISCONNECT_TIMEOUT: 'PLAYER_DISCONNECT_TIMEOUT',
  GAME_ABORTED_ABSENT: 'GAME_ABORTED_ABSENT',
  GAME_BOTH_ABSENT: 'GAME_BOTH_ABSENT',
  GAME_OUTAGE_VOID: 'GAME_OUTAGE_VOID',
});

/**
 * @param {any} io
 * @param {string} channel  socket.io room: a room id, or a tournament match channel
 * @param {string} code  one of SYS
 * @param {Record<string, any>} [vars]
 */
function systemChat(io, channel, code, vars = {}) {
  io.to(channel).emit('chat:message', { from: null, fromId: null, code, vars, timestamp: Date.now(), isSystem: true });
}

/** The room's host changed hands. */
function announceHost(io, room) {
  const host = room.users.get(room.host);
  systemChat(io, room.roomId, SYS.ROOM_NEW_HOST, { name: host ? host.displayName : '—' });
}

module.exports = { SYS, systemChat, announceHost };
