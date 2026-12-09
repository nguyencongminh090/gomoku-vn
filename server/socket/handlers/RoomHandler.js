// @ts-check
'use strict';

/**
 * RoomHandler.js — Socket events for the room management domain.
 *
 * Events handled:
 *   room:leave    — leave the current room (resign first if in an active game)
 *   room:detach   — the page left the room, the socket lives on: same grace as a drop (F572)
 *   room:sit      — take a player slot
 *   room:stand    — vacate a player slot
 *   room:settings — update room settings (host only)
 *   room:ready    — confirm Start (Start modal); triggers game start when both players confirm
 *   room:kick     — kick a user from the room (host only)
 *
 * Start-modal ready window: once both player slots are filled, players wait
 * (no countdown) until one of them clicks Start. That opens a 15s
 * server-authoritative countdown for the other seat (see state.js
 * handleReadyClick). If they don't confirm in time, it counts as one miss
 * (up to 3) — see RoomManager.registerReadyMiss and instruction.md §B36.
 */

const logger      = require('../../utils/logger');
const roomManager = require('../../managers/RoomManager');
const attachments = require('../attachments');
const gameControl = require('../game-control');
const { syncRoomPresence } = require('../room-presence');
const {
  broadcastLobbyUpdate,
  broadcastRoomUpdate,
  cleanupRoomTimer,
  cleanupReadyTimer,
  findSocketsByUserId,
  isSocketActive,
  clearReadyState,
  handleReadyClick,
  setSocketPresence,
} = require('../state');
const { onValidated } = require('../../contracts/socket');
const {
  roomLeaveSchema,
  roomDetachSchema,
  pageSetSchema,
  roomTakeControlSchema,
  roomSitSchema,
  roomStandSchema,
  roomReadySchema,
  roomPresenceSchema,
  roomSettingsSchema,
  roomKickSchema,
} = require('../../contracts/room');

// Lazy-require GameHandler to avoid circular dependency at load time
function getGameHandler() { return require('./GameHandler'); }
function getDisconnectHandler() { return require('./DisconnectHandler'); }

/**
 * Register room-domain event listeners on a socket.
 *
 * @param {import('socket.io').Server} io
 * @param {import('../../contracts/socket').AuthedSocket} socket
 */
function register(io, socket) {
  const user = socket.user;

  onValidated(socket, 'room:leave', roomLeaveSchema, () => {
    const roomId = roomManager.getRoomIdByUser(user.userId);
    if (!roomId) return;

    const room = roomManager.getRoom(roomId);
    // F573: leaving from a view-only sibling tab while another tab actively controls an ongoing game
    // detaches only this tab instead of forfeiting the controlling tab's game.
    if (room && room.gameState && room.gameState.status === 'ongoing'
        && room.gameState.players.some(p => p.userId === user.userId)
        && gameControl.hasOtherController(gameControl.roomKey(roomId), user.userId, socket)) {
      attachments.detachRoom(socket);
      socket.leave(roomId);
      socket.emit('room:left');
      return;
    }

    if (room) {
      // Force-resign if an active game is in progress
      if (room.gameState && room.gameState.status === 'ongoing') {
        const isPlayer = room.gameState.players.some(p => p.userId === user.userId);
        if (isPlayer) {
          const result = room.gameState.resign(user.userId);
          if (!result.error) {
            const gameResult = room.gameState.result;
            getGameHandler().handleGameEnd(io, room);
            io.to(roomId).emit('game:ended', {
              result: gameResult,
              scoreTable: room.scoreTable,
              scoreHistory: room.scoreHistory || [],
            });
            io.to(roomId).emit('chat:message', {
              from: null, fromId: null,
              text: `${user.displayName} rời phòng (xử thua).`,
              code: 'ROOM_PLAYER_LEFT_FORFEIT', vars: { name: user.displayName },
              timestamp: Date.now(), isSystem: true,
            });
          }
        }
      }

      io.to(roomId).emit('chat:message', {
        from: null, fromId: null,
        text: `${user.displayName} đã rời phòng.`,
        code: 'ROOM_PLAYER_LEFT', vars: { name: user.displayName },
        timestamp: Date.now(), isSystem: true,
      });
    }

    getDisconnectHandler().dropGrace(user.userId, roomId);
    const result = roomManager.leaveRoom(user.userId);
    gameControl.clearUserFromBoard(gameControl.roomKey(roomId), user.userId);
    if (result.destroyed) gameControl.clearBoard(gameControl.roomKey(roomId));
    for (const s of findSocketsByUserId(io, user.userId, socket.id)) {
      if (!attachments.isInRoom(s, roomId)) continue;
      attachments.detachRoom(s);
      s.leave(roomId);
      s.emit('room:left');
    }
    attachments.detachRoom(socket);
    socket.leave(roomId);
    socket.emit('room:left');

    if (result.destroyed) {
      cleanupRoomTimer(roomId);
      cleanupReadyTimer(roomId);
      broadcastLobbyUpdate(io, roomId);
    } else if (result.room) {
      clearReadyState(io, result.room);
      broadcastRoomUpdate(io, result.room);
      if (result.hostTransferred) {
        const newHost = result.room.users.get(result.room.host);
        io.to(roomId).emit('chat:message', {
          from: null, fromId: null,
          text: `${newHost ? newHost.displayName : '—'} là chủ phòng mới.`,
          code: 'ROOM_NEW_HOST', vars: { name: newHost ? newHost.displayName : '—' },
          timestamp: Date.now(), isSystem: true,
        });
      }
      broadcastLobbyUpdate(io, roomId);
    }
  });

  onValidated(socket, 'room:detach', roomDetachSchema, () => getDisconnectHandler().handleDetach(io, socket));

  // F586: v2 SPA route change; `page` otherwise comes from the handshake only. Never decides room presence (F572).
  onValidated(socket, 'page:set', pageSetSchema, ({ page }) => attachments.setPage(socket, page));

  // F573: view-only tab requests to become the one controlling tab for this room.
  onValidated(socket, 'room:take_control', roomTakeControlSchema, (payload, ack) => {
    /** @param {import('../../contracts/room').RoomTakeControlAck} body */
    const reply = (body) => { if (typeof ack === 'function') ack(body); };
    const roomId = roomManager.getRoomIdByUser(user.userId);
    if (!roomId || (payload.roomId && payload.roomId !== roomId)) {
      return reply({ ok: false, code: 'NO_ACTIVE_GAME' });
    }
    const res = gameControl.takeOver(gameControl.roomKey(roomId), user.userId, socket);
    if (!res.ok) {
      socket.emit('room:error', { message: 'Ván đấu đang được điều khiển ở tab khác.', code: 'NOT_CONTROLLING_TAB' });
      return reply({ ok: false, code: 'NOT_CONTROLLING_TAB' });
    }
    if (res.prev) gameControl.emitRoomControl(res.prev, roomId, false);
    gameControl.emitRoomControl(socket, roomId, true);
    return reply({ ok: true, roomId });
  });

  onValidated(socket, 'room:sit', roomSitSchema, (payload) => {
    const result = roomManager.sitDown(user.userId, payload.slot);
    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }
    clearReadyState(io, result.room);
    broadcastRoomUpdate(io, result.room);
    broadcastLobbyUpdate(io, result.room.roomId);
  });

  onValidated(socket, 'room:stand', roomStandSchema, () => {
    const result = roomManager.standUp(user.userId);
    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }
    clearReadyState(io, result.room);
    broadcastRoomUpdate(io, result.room);
    broadcastLobbyUpdate(io, result.room.roomId);
  });

  // Client-reported tab-visibility state (Page Visibility API) — drives the
  // "leaved site" (away) status dot on the slot cards. Silent on error: this
  // fires often (every tab switch) and isn't worth surfacing a toast for a
  // stale/out-of-room event.
  // #372 / F573: site-wide away = ALL active tabs away; room presence = ANY tab on that room active.
  const onPresence = (/** @type {import('../../contracts/room').RoomPresencePayload} */ payload) => {
    // An evicted socket (replaced by another session/tab, still draining) must not overwrite live state.
    if (!isSocketActive(socket)) return;
    const presence = payload.presence;
    setSocketPresence(socket, presence);
    const roomId = roomManager.getRoomIdByUser(user.userId);
    if (!roomId) return; // not in a room: the site-wide state above is all there is
    // #373 / F573 / B575: aggregate across all active tabs showing THIS room; a lobby tab never marks the table away.
    syncRoomPresence(io, user.userId, roomId);
  };
  onValidated(socket, 'room:presence', roomPresenceSchema, onPresence);
  onValidated(socket, 'presence:set', roomPresenceSchema, onPresence);

  onValidated(socket, 'room:settings', roomSettingsSchema, (payload) => {
    const result = roomManager.updateSettings(user.userId, payload.settings);
    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }
    const roomId = result.room.roomId;
    // Settings changes reset ready for seated players (RoomManager.updateSettings) —
    // cancel any in-flight countdown rather than leaving a stale one running;
    // it does NOT auto-restart (a player must click Start again).
    clearReadyState(io, result.room);
    // The one room:updated that must carry `settings`: this is the only event
    // where they actually changed, and clients merge rather than replace, so
    // this is where they learn the new values. See RoomManager.serializeRoomUpdate.
    broadcastRoomUpdate(io, result.room, { settings: true });
    broadcastLobbyUpdate(io, result.room.roomId);
    if (!result.changes || !result.changes.length) return; // no-op save: nothing to announce (#286)
    io.to(roomId).emit('chat:message', {
      from: null, fromId: null,
      text: 'Cài đặt phòng đã được thay đổi.',
      code: 'ROOM_SETTINGS_CHANGED', vars: { changes: result.changes },
      timestamp: Date.now(), isSystem: true,
    });
  });

  onValidated(socket, 'room:ready', roomReadySchema, () => {
    const result = roomManager.confirmStart(user.userId);
    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }

    const room = result.room;

    // Both players confirmed → start the game
    if (result.allReady) {
      cleanupReadyTimer(room.roomId);
      room.readyDeadline = null;
      room.readyMissCount = 0;
      broadcastRoomUpdate(io, room);
      getGameHandler().startGame(io, room);
    } else {
      // First click of the pair — open the 15s window for the other seat.
      handleReadyClick(io, room);
      broadcastRoomUpdate(io, room);
    }
  });

  onValidated(socket, 'room:kick', roomKickSchema, (payload) => {
    const targetId = /** @type {any} */ (payload.userId);
    if (!targetId) {
      socket.emit('room:error', { message: 'Thiếu thông tin người dùng.', code: 'MISSING_USER_INFO' });
      return;
    }

    const roomId = roomManager.getRoomIdByUser(user.userId);
    const result = roomManager.kickUser(user.userId, targetId);
    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }

    const kickedRoomId = roomId || (result.room && result.room.roomId);
    if (!kickedRoomId) return;
    gameControl.clearUserFromBoard(gameControl.roomKey(kickedRoomId), targetId);
    const kickedSockets = findSocketsByUserId(io, targetId);
    for (const s of kickedSockets) {
      if (attachments.isInRoom(s, kickedRoomId)) attachments.detachRoom(s);
      s.leave(kickedRoomId);
      s.emit('room:kicked', { message: 'Bạn đã bị mời ra khỏi phòng.', code: 'KICKED' });
    }

    clearReadyState(io, result.room);
    broadcastRoomUpdate(io, result.room);
    broadcastLobbyUpdate(io, kickedRoomId);
  });
}

module.exports = { register };
