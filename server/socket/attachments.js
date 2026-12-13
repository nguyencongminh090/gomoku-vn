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
 *
 * `page` (F573): which page the socket belongs to, from auth.page (socket-client.js pageType). Used to pick the
 * one tab that gets a sound or a redirect among the pages that handle that event. null = a client from before
 * auth.page that is neither a room nor a match page; it may be the lobby, so it counts as able.
 */

const _records = new WeakMap();
const PAGES = new Set(['lobby', 'room', 'tournament', 'tmatch']);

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
      page: PAGES.has(auth.page) ? auth.page : (auth.roomPage === true && 'room') || (pairingId && 'tmatch') || null,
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

/** Pairings whose match page this socket shows (F642: the waiting page un-readies on disconnect). */
function matchesOf(socket) { return [..._rec(socket).matches]; }

/** Keeps an absence from starting in this pairing. */
function atMatch(socket, pairingId) { return _rec(socket).anywhere || isInMatch(socket, pairingId); }

// ── Page type (F573) ────────────────────────────────────────────────────────

/** F586: an SPA route change tells the server which page this socket now shows (allowlist = the handshake's). */
function setPage(socket, page) { if (PAGES.has(page)) _rec(socket).page = page; }

/** Only the lobby page loads private-chat.js, so only it shows a DM and plays its sound. */
function showsDm(socket) { const { page } = _rec(socket); return page === 'lobby' || page === null; }

/** True when this socket is on room.html (handles `room:joined` in-place without reloading). */
function isRoomPage(socket) { return _rec(socket).page === 'room'; }

/** True when this socket is showing a casual room or tournament match board (B578 reclaim victim tie-break). */
function isBoardPage(socket) {
  const r = _rec(socket);
  return r.page === 'room' || r.page === 'tmatch' || !!r.roomId || r.matches.size > 0;
}

/** Pages that act on an unasked `room:joined` (lobby.js navigates to the room, room-socket.js shows it). */
function opensRooms(socket) { return showsDm(socket) || isRoomPage(socket); }

module.exports = {
  setPage, showsDm, isRoomPage, isBoardPage, opensRooms,
  attachRoom, detachRoom, isInRoom, isRoomPageOf, atRoom,
  attachMatch, detachMatch, isInMatch, atMatch, matchesOf,
};
