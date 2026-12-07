'use strict';

/**
 * attachments.js — which board each socket is showing (F572). The ONE source for "is this player at the
 * table?"; being logged in (any live socket, state.js `_userSockets`) is a separate question.
 *
 * enter  = handshake naming the board (auth.roomPage / roomId / tmatchPairingId), room:create, room:join,
 *          tmatch:subscribe
 * detach = room:detach / tmatch:unsubscribe (page left, socket alive): same grace as a drop
 * leave  = room:leave: immediate
 *
 * A record is built from the handshake on first use, so a reconnecting socket already counts while the
 * stale one it replaces is being evicted. Kept per socket (WeakMap): it goes away with the socket, and
 * callers pass the user's live sockets (findSocketsByUserId), so there is no second user index to drift.
 *
 * `anywhere`: a client that cannot say where it is (no boolean auth.roomPage, pre-#422) counts as present
 * on every board, as before F572. `unsettled`: a room page before its room is known (create intent, or a
 * link to another room): it shows whatever room:joined it gets.
 */

const _records = new WeakMap();

function _rec(socket) {
  let r = _records.get(socket);
  if (!r) {
    const auth = (socket.handshake && socket.handshake.auth) || {};
    const str = (v) => (typeof v === 'string' && v ? v : null);
    const pairingId = str(auth.tmatchPairingId);
    r = {
      anywhere: typeof auth.roomPage !== 'boolean',
      unsettled: auth.roomPage === true,
      roomId: str(auth.roomId),
      matches: new Set(pairingId ? [pairingId] : []),
    };
    _records.set(socket, r);
  }
  return r;
}

// ── Casual rooms (one per socket) ───────────────────────────────────────────

function attachRoom(socket, roomId) {
  const r = _rec(socket);
  r.roomId = roomId;
  r.unsettled = false;
}

/** The socket no longer shows a room. From here on it is known not to be "anywhere". */
function detachRoom(socket) {
  const r = _rec(socket);
  r.roomId = null;
  r.unsettled = false;
  r.anywhere = false;
}

/** This socket named or entered exactly this room. */
function isInRoom(socket, roomId) { return !!roomId && _rec(socket).roomId === roomId; }

/** A room page showing this room (or about to show it). */
function isRoomPageOf(socket, roomId) { return isInRoom(socket, roomId) || _rec(socket).unsettled; }

/** Counts as present in the user's room: may resume its game, and keeps an absence from starting. */
function atRoom(socket, roomId) { return _rec(socket).anywhere || isRoomPageOf(socket, roomId); }

// ── Tournament matches ──────────────────────────────────────────────────────

function attachMatch(socket, pairingId) { _rec(socket).matches.add(pairingId); }

function detachMatch(socket, pairingId) {
  const r = _rec(socket);
  r.matches.delete(pairingId);
  r.anywhere = false;
}

/** The match page of this pairing: the only kind of socket that resumes its grace (#567). */
function isInMatch(socket, pairingId) { return _rec(socket).matches.has(pairingId); }

/** Keeps an absence from starting in this pairing. */
function atMatch(socket, pairingId) { return _rec(socket).anywhere || isInMatch(socket, pairingId); }

module.exports = {
  attachRoom, detachRoom, isInRoom, isRoomPageOf, atRoom,
  attachMatch, detachMatch, isInMatch, atMatch,
};
