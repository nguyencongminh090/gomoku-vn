'use strict';

/**
 * #522 — send one accepted move to a room in both wire formats.
 * Sockets that announced `auth.moved2` sit in CAP_ROOM; they get the positional `game:moved2`,
 * everyone else (old PWAs, spectator tools) the object on `game:moved`. Membership is intersected
 * at emit time from the adapter, so no join/leave site (incl. socketsLeave) needs to know.
 */
const MovedCodec = require('../../client/js/moved-codec');

const logger = require('../utils/logger');

const CAP_ROOM = 'cap:moved2';

// Removal switch: once no move has reached a legacy (object-format) socket for this long,
// say so once. Then delete the legacy emit + CAP_ROOM split (docs/todo/F522).
const SAFE_AFTER_MS = 24 * 60 * 60 * 1000;
let sinceMs = Date.now();   // last time a legacy socket was served, or process start
let announced = false;

function noteLegacy(count) {
  const now = Date.now();
  if (count > 0) { sinceMs = now; announced = false; return; }
  if (!announced && now - sinceMs >= SAFE_AFTER_MS) {
    announced = true;
    logger.info('[moved2] no legacy game:moved receiver for 24h — safe to remove the object format (F522)');
  }
}
function _resetForTest() { sinceMs = Date.now(); announced = false; }

function emitMoved(io, roomId, payload) {
  const adapter = io.of && io.of('/') && io.of('/').adapter;
  const members = adapter && adapter.rooms && adapter.rooms.get(roomId);
  const caps = adapter && adapter.rooms && adapter.rooms.get(CAP_ROOM);
  const v2 = [];
  if (members && caps) for (const id of members) if (caps.has(id)) v2.push(id);
  if (members) noteLegacy(members.size - v2.length);
  const legacy = io.to(roomId);
  (v2.length && legacy.except ? legacy.except(CAP_ROOM) : legacy).emit('game:moved', payload);
  if (v2.length) io.to(v2).emit('game:moved2', MovedCodec.encode(payload));
}

/** Replay to one socket (retried moveId). */
function emitMovedTo(socket, payload) {
  if (socket.data && socket.data.moved2) socket.emit('game:moved2', MovedCodec.encode(payload));
  else socket.emit('game:moved', payload);
}

module.exports = { CAP_ROOM, SAFE_AFTER_MS, emitMoved, emitMovedTo, _resetForTest };
