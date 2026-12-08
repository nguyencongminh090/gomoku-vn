'use strict';

/**
 * game-control.js — one controlling tab per game per player (F573).
 *
 * Own module (not in state.js, same lesson as attachments.js) so handler tests that mock state.js still
 * exercise real controller enforcement. Keyed by boardKey ('room:<roomId>' | 'tmatch:<pairingId>') →
 * Map<userId, socket>.
 *
 *   - First attached socket of a player on a board holds control (`controlling: true`).
 *   - Additional tabs of the same player on that board are view-only (`controlling: false`) until they
 *     take over (`room:take_control` / `tmatch:take_control`).
 *   - Same-tab reconnect transfers control from the replaced socket to the new one.
 *   - Controller disconnect/detach auto-promotes another attached active socket (preferring non-away),
 *     or clears the slot when none remain (F572 absence grace takes over).
 */

const attachments = require('./attachments');

/** boardKey → Map<userId, Socket> */
const _boards = new Map();

const roomKey = (roomId) => `room:${roomId}`;
const matchKey = (pairingId) => `tmatch:${pairingId}`;

function _isAttached(boardKey, socket) {
  if (!socket) return false;
  if (boardKey.startsWith('room:')) return attachments.atRoom(socket, boardKey.slice(5));
  if (boardKey.startsWith('tmatch:')) return attachments.atMatch(socket, boardKey.slice(7));
  return false;
}

function _isAlive(socket, io) {
  if (!socket || socket._evicted || socket.disconnected === true || socket.connected === false) return false;
  if (io && io.sockets && io.sockets.sockets && typeof io.sockets.sockets.get === 'function' && socket.id) {
    if (io.sockets.sockets.get(socket.id) !== socket) return false;
  }
  return true;
}

function _isLiveAt(boardKey, socket, io) {
  return _isAlive(socket, io) && _isAttached(boardKey, socket);
}

function _boardMap(boardKey, create = false) {
  let m = _boards.get(boardKey);
  if (!m && create) {
    m = new Map();
    _boards.set(boardKey, m);
  }
  return m || null;
}

/** Return the current live, attached controller socket for `(boardKey, userId)`, or null. */
function getController(boardKey, userId, io = null) {
  const m = _boardMap(boardKey);
  if (!m) return null;
  const cur = m.get(userId);
  if (!cur) return null;
  if (_isLiveAt(boardKey, cur, io)) return cur;
  m.delete(userId);
  if (m.size === 0) _boards.delete(boardKey);
  return null;
}

/**
 * Assign `socket` as controller if none is currently live on `boardKey` for `userId`.
 * @returns {boolean} true if `socket` is now the controller, false if another tab holds control
 */
function ensureController(boardKey, userId, socket, io = null) {
  if (!boardKey || !userId || !_isLiveAt(boardKey, socket, io)) return false;
  const cur = getController(boardKey, userId, io);
  if (!cur || cur === socket) {
    _boardMap(boardKey, true).set(userId, socket);
    return true;
  }
  return false;
}

/**
 * Server-enforced read-only check before any state-mutating game action.
 * Refuses unattached sockets and non-controlling sibling tabs; never mutates the controller map.
 */
function canAct(boardKey, userId, socket, io = null) {
  if (!boardKey || !userId || !_isLiveAt(boardKey, socket, io)) return false;
  const cur = getController(boardKey, userId, io);
  if (!cur) return true;
  return cur === socket;
}

/** True when a DIFFERENT live attached socket currently controls `(boardKey, userId)`. */
function hasOtherController(boardKey, userId, socket, io = null) {
  const cur = getController(boardKey, userId, io);
  return !!cur && cur !== socket;
}

/**
 * Transfer control to `socket` (must be alive and attached to `boardKey`).
 * @returns {{ ok: boolean, prev: object|null }}
 */
function takeOver(boardKey, userId, socket) {
  if (!boardKey || !userId || !_isLiveAt(boardKey, socket)) return { ok: false, prev: null };
  const prev = getController(boardKey, userId);
  _boardMap(boardKey, true).set(userId, socket);
  return { ok: true, prev: prev && prev !== socket ? prev : null };
}

/** Same-tab reconnect: move every board control held by `oldSocket` onto `newSocket`. */
function transferOnReconnect(oldSocket, newSocket) {
  if (!oldSocket || !newSocket || !oldSocket.user) return;
  const userId = oldSocket.user.userId;
  for (const m of _boards.values()) {
    if (m.get(userId) === oldSocket) m.set(userId, newSocket);
  }
}

/**
 * Release control held by `socket` on `boardKey` (disconnect or detach).
 * If another live attached socket of `userId` remains in `candidates`, promotes one (preferring
 * non-away when `isAway` is supplied) and returns it.
 */
function releaseSocket(boardKey, userId, socket, candidates = [], isAway = null) {
  const m = _boardMap(boardKey);
  if (!m || m.get(userId) !== socket) return null;
  m.delete(userId);
  const eligible = candidates.filter((s) => s !== socket && _isLiveAt(boardKey, s));
  let promoted = null;
  if (eligible.length > 0) {
    const rev = eligible.slice().reverse();
    promoted = (typeof isAway === 'function' && rev.find((s) => !isAway(s))) || rev[0];
    m.set(userId, promoted);
  } else if (m.size === 0) {
    _boards.delete(boardKey);
  }
  return promoted;
}

/**
 * Release every board controlled by `socket` (called on disconnect). Returns `[{ boardKey, promoted }]`
 * for boards where another tab was promoted.
 */
function releaseAllForSocket(socket, candidates = [], isAway = null) {
  if (!socket || !socket.user) return [];
  const userId = socket.user.userId;
  const promotions = [];
  for (const boardKey of [..._boards.keys()]) {
    const promoted = releaseSocket(boardKey, userId, socket, candidates, isAway);
    if (promoted) promotions.push({ boardKey, promoted });
  }
  return promotions;
}

function clearUserFromBoard(boardKey, userId) {
  const m = _boardMap(boardKey);
  if (!m) return;
  m.delete(userId);
  if (m.size === 0) _boards.delete(boardKey);
}

function clearBoard(boardKey) {
  _boards.delete(boardKey);
}

function emitRoomControl(socket, roomId, controlling) {
  if (socket && typeof socket.emit === 'function') {
    socket.emit('room:control', { roomId, controlling: !!controlling });
  }
}

function emitMatchControl(socket, pairingId, controlling) {
  if (socket && typeof socket.emit === 'function') {
    socket.emit('tmatch:control', { pairingId, controlling: !!controlling });
  }
}

/** Emit control event for a promoted boardKey (room or tmatch). */
function emitPromotion(boardKey, socket) {
  if (boardKey.startsWith('room:')) emitRoomControl(socket, boardKey.slice(5), true);
  else if (boardKey.startsWith('tmatch:')) emitMatchControl(socket, boardKey.slice(7), true);
}

function _reset() {
  _boards.clear();
}

module.exports = {
  roomKey,
  matchKey,
  getController,
  ensureController,
  canAct,
  hasOtherController,
  takeOver,
  transferOnReconnect,
  releaseSocket,
  releaseAllForSocket,
  clearUserFromBoard,
  clearBoard,
  emitRoomControl,
  emitMatchControl,
  emitPromotion,
  _reset,
};
