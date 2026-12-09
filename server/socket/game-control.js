'use strict';

/**
 * game-control.js — one controlling tab per game per player (F573).
 *
 * Own module (not in state.js, same lesson as attachments.js) so handler tests that mock state.js still
 * exercise real controller enforcement. Keyed by boardKey ('room:<roomId>' | 'tmatch:<pairingId>') →
 * Map<userId, { socket, claims }>.
 *
 *   - First attached socket of a player on a board holds control (`controlling: true`).
 *   - Additional tabs of the same player on that board are view-only (`controlling: false`) until they
 *     take over (`room:take_control` / `tmatch:take_control`).
 *   - Same-tab reconnect transfers control from the replaced socket to the new one.
 *   - Controller disconnect/detach auto-promotes another attached active socket (preferring non-away),
 *     or leaves the slot empty when none remain (F572 absence grace takes over).
 *   - A controller that DROPPED keeps a claim (its tab's clientId + sessionId): the promoted sibling only
 *     stands in, and the tab gets control back when it reconnects. Claims are ordered, oldest first, because
 *     an outage drops every tab and they return in any order. "Play here" (takeOver) voids all claims.
 */

const attachments = require('./attachments');

/** boardKey → Map<userId, { socket: Socket|null, claims: Array<{ clientId, sessionId }> }> */
const _boards = new Map();

/** Every reload of a controlling tab leaves a claim nobody can use (clientId is per page load): keep the newest. */
const MAX_CLAIMS = 8;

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

function _record(boardKey, userId) {
  const m = _boardMap(boardKey, true);
  let rec = m.get(userId);
  if (!rec) {
    rec = { socket: null, claims: [] };
    m.set(userId, rec);
  }
  return rec;
}

function _claimIndex(rec, socket) {
  if (!socket.clientId) return -1;
  return rec.claims.findIndex((c) => c.clientId === socket.clientId && c.sessionId === socket.sessionId);
}

/**
 * Return the current live, attached controller socket for `(boardKey, userId)`, or null.
 * @param {any} boardKey
 * @param {any} userId
 * @param {any} [io]
 */
function getController(boardKey, userId, io = null) {
  const m = _boardMap(boardKey);
  const rec = m && m.get(userId);
  return rec && _isLiveAt(boardKey, rec.socket, io) ? rec.socket : null;
}

/**
 * Assign `socket` as controller if none is currently live on `boardKey` for `userId`, or if its tab held
 * control when it dropped: then the tab standing in for it is told `controlling: false` here.
 * @returns {boolean} true if `socket` is now the controller, false if another tab holds control
 * @param {any} boardKey
 * @param {any} userId
 * @param {any} socket
 * @param {any} [io]
 */
function ensureController(boardKey, userId, socket, io = null) {
  if (!boardKey || !userId || !_isLiveAt(boardKey, socket, io)) return false;
  const cur = getController(boardKey, userId, io);
  if (cur === socket) return true;
  const rec = _record(boardKey, userId);
  const claim = _claimIndex(rec, socket);
  if (cur && claim < 0) return false;
  if (claim >= 0) rec.claims.length = claim; // later claims belong to tabs that only stood in for this one
  rec.socket = socket;
  if (cur) emitControl(boardKey, cur, false);
  return true;
}

/**
 * Server-enforced read-only check before any state-mutating game action.
 * Refuses unattached sockets and non-controlling sibling tabs; never mutates the controller map.
 * @param {any} boardKey
 * @param {any} userId
 * @param {any} socket
 * @param {any} [io]
 */
function canAct(boardKey, userId, socket, io = null) {
  if (!boardKey || !userId || !_isLiveAt(boardKey, socket, io)) return false;
  const cur = getController(boardKey, userId, io);
  if (!cur) return true;
  return cur === socket;
}

/**
 * True when a DIFFERENT live attached socket currently controls `(boardKey, userId)`.
 * @param {any} boardKey
 * @param {any} userId
 * @param {any} socket
 * @param {any} [io]
 */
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
  const rec = _record(boardKey, userId);
  rec.socket = socket;
  rec.claims = [];
  return { ok: true, prev: prev && prev !== socket ? prev : null };
}

/** Same-tab reconnect: move every board control held by `oldSocket` onto `newSocket`. */
function transferOnReconnect(oldSocket, newSocket) {
  if (!oldSocket || !newSocket || !oldSocket.user) return;
  const userId = oldSocket.user.userId;
  for (const m of _boards.values()) {
    const rec = m.get(userId);
    if (rec && rec.socket === oldSocket) rec.socket = newSocket;
  }
}

/**
 * Release control held by `socket` on `boardKey` (disconnect or detach).
 * If another live attached socket of `userId` remains in `candidates`, promotes one (preferring
 * non-away when `isAway` is supplied) and returns it.
 * `dropped`: the connection was lost (not a detach), so the tab keeps a claim for when it reconnects.
 * @param {any} boardKey
 * @param {any} userId
 * @param {any} socket
 * @param {any[]} [candidates]
 * @param {any} [isAway]
 * @param {boolean} [dropped]
 */
function releaseSocket(boardKey, userId, socket, candidates = [], isAway = null, dropped = false) {
  const m = _boardMap(boardKey);
  const rec = m && m.get(userId);
  if (!rec || rec.socket !== socket) return null;
  if (dropped && socket.clientId && _isAttached(boardKey, socket)) {
    rec.claims.push({ clientId: socket.clientId, sessionId: socket.sessionId });
    if (rec.claims.length > MAX_CLAIMS) rec.claims.shift();
  }
  const eligible = candidates.filter((s) => s !== socket && _isLiveAt(boardKey, s));
  const rev = eligible.reverse();
  const promoted = (typeof isAway === 'function' && rev.find((s) => !isAway(s))) || rev[0] || null;
  rec.socket = promoted;
  if (!promoted && rec.claims.length === 0) clearUserFromBoard(boardKey, userId);
  return promoted;
}

/**
 * Release every board controlled by `socket` (called on disconnect). Returns `[{ boardKey, promoted }]`
 * for boards where another tab was promoted.
 * @param {any} socket
 * @param {any[]} [candidates]
 * @param {any} [isAway]
 */
function releaseAllForSocket(socket, candidates = [], isAway = null) {
  if (!socket || !socket.user) return [];
  const userId = socket.user.userId;
  const promotions = [];
  for (const boardKey of [..._boards.keys()]) {
    const promoted = releaseSocket(boardKey, userId, socket, candidates, isAway, true);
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

/** Emit the control event that fits boardKey (room or tmatch). */
function emitControl(boardKey, socket, controlling) {
  if (boardKey.startsWith('room:')) emitRoomControl(socket, boardKey.slice(5), controlling);
  else if (boardKey.startsWith('tmatch:')) emitMatchControl(socket, boardKey.slice(7), controlling);
}

function emitPromotion(boardKey, socket) {
  emitControl(boardKey, socket, true);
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
