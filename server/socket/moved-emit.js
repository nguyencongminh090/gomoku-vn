'use strict';

/**
 * #522 — an accepted move goes out only as the positional `game:moved2` (see client-v2/src/shared/js/moved-codec.js).
 * The old `game:moved` object format was removed once no client needed it.
 */
const MovedCodec = require('../../client-v2/src/shared/js/moved-codec');

function emitMoved(io, roomId, payload) {
  io.to(roomId).emit('game:moved2', MovedCodec.encode(payload));
}

/** Replay to one socket (retried moveId). */
function emitMovedTo(socket, payload) {
  socket.emit('game:moved2', MovedCodec.encode(payload));
}

module.exports = { emitMoved, emitMovedTo };
