'use strict';

/**
 * #532 — since #522 an accepted move is broadcast only as the positional
 * `game:moved2` (server/socket/moved-emit.js). Waits for the next one on
 * `socket` and decodes it back to the object form ({color, nextTurn, gameOver, …})
 * using the seat list from `game:init` (`players`: [{userId, color}]).
 */
const MovedCodec = require('../../client-v2/src/shared/js/moved-codec');

const MOVED_EVENT = 'game:moved2';

function waitForMove(socket, players, timeoutMs) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { cleanup(); reject(new Error(`timeout waiting for ${MOVED_EVENT}`)); }, timeoutMs);
    function handler(frame) { cleanup(); resolve(MovedCodec.decode(frame, players)); }
    function cleanup() { clearTimeout(to); socket.off(MOVED_EVENT, handler); }
    socket.on(MOVED_EVENT, handler);
  });
}

module.exports = { waitForMove, MOVED_EVENT };
