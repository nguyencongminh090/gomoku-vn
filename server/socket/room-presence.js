'use strict';

/**
 * room-presence.js — Single source for recomputing a user's room presence across their
 * active tabs on that room, forwarding changes to FairPlayPresence (#496, B575), and
 * broadcasting room:updated.
 *
 * Used by RoomHandler (onPresence), DisconnectHandler (handleDetach), and SocketHandler (disconnect).
 */

const roomManager = require('../managers/RoomManager');
const fairPlay = require('../managers/FairPlayPresence');
const attachments = require('./attachments');
const state = require('./state');

/**
 * Recompute room presence for `userId` in `roomId` from their active tabs in that room.
 *
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {string} roomId
 * @param {object} [opts]
 * @param {Array}   [opts.sockets]     - user's active sockets (defaults to state.getActiveSockets(userId))
 * @param {boolean} [opts.skipIfEmpty] - when true (disconnect / detach), do nothing if no tabs remain on
 *                                       this room; the absence path reports to fair-play itself (B575).
 * @returns {{ room: object, changed?: boolean } | null}
 */
function syncRoomPresence(io, userId, roomId, { sockets, skipIfEmpty = false } = {}) {
  if (!roomId || typeof roomManager.setPresence !== 'function') return null;
  const active = sockets !== undefined
    ? sockets
    : (typeof state.getActiveSockets === 'function' ? state.getActiveSockets(userId) : []);
  const roomSocks = active.filter((s) => attachments.isInRoom(s, roomId));
  if (skipIfEmpty && roomSocks.length === 0) return null;

  const isAway = typeof state.isSocketAway === 'function' ? state.isSocketAway : () => false;
  const nextPresence = roomSocks.some((s) => !isAway(s)) ? 'active' : 'away';
  const res = roomManager.setPresence(userId, nextPresence);
  if (!res || res.error || res.changed === false || !res.room) return res || null;

  // #496 / B575: a seated player's away stretches in a rated game feed the staff-only fair-play summary.
  if (typeof fairPlay.onPresence === 'function') {
    fairPlay.onPresence(res.room.gameState, userId, nextPresence);
  }
  state.broadcastRoomUpdate(io, res.room);
  return res;
}

module.exports = { syncRoomPresence };
