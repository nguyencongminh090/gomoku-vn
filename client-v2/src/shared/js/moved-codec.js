'use strict';

/**
 * moved-codec.js — compact positional wire format for `game:moved` (#522).
 *
 * Pure, UMD-wrapped (server `require()`s it, the room loads it as a classic script →
 * `globalThis.MovedCodec`). Sent as the `game:moved2` event to sockets that announced
 * `auth.moved2`; everyone else still gets the old object on `game:moved`.
 *
 * Frame: [x, y, moveCount, flags, a, b, serverTime, result?]
 *   flags bit0 mover is WHITE · bit1 gameOver · bit2 undoCancelled
 *         bit3 timerSync present (a=black s, b=white s, serverTime) · bit4 clock running
 *         bit5 plain `timer` pair present (game-over moves; a=black, b=white)
 *   result (only when gameOver) is the engine result object, untouched.
 * Dropped because derivable: nextTurn (the other seat), activeColor (the other colour),
 * deadline (= serverTime + active seconds*1000 — TimerManager.getSync reads one `now` for both).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MovedCodec = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const WHITE = 1, OVER = 2, UNDO = 4, SYNC = 8, RUN = 16, TIMER = 32;

  /** Old-format movePayload → positional array. */
  function encode(p) {
    let f = 0;
    if (p.color === 'WHITE') f |= WHITE;
    if (p.gameOver) f |= OVER;
    if (p.undoCancelled) f |= UNDO;
    let a = 0, b = 0, st = 0;
    if (p.timerSync) {
      f |= SYNC;
      if (p.timerSync.running) f |= RUN;
      a = p.timerSync.black; b = p.timerSync.white; st = p.timerSync.serverTime;
    } else if (p.timer) {
      f |= TIMER;
      a = p.timer.black; b = p.timer.white;
    }
    const out = [p.x, p.y, p.moveCount, f, a, b, st];
    if (p.gameOver) out.push(p.result || null);
    return out;
  }

  /**
   * Positional array → the old-format object. `players` is the room's seat list
   * ({userId, color:'BLACK'|'WHITE'}) so nextTurn can be recovered.
   */
  function decode(arr, players) {
    const [x, y, moveCount, f, a, b, st] = arr;
    const color = (f & WHITE) ? 'WHITE' : 'BLACK';
    const over = !!(f & OVER);
    const next = over ? null : (players || []).find((p) => p.color !== color);
    const out = { x, y, color, nextTurn: next ? next.userId : null, moveCount };
    if (f & UNDO) out.undoCancelled = true;
    if (over) { out.gameOver = true; out.result = arr[7] || null; }
    if (f & SYNC) {
      const active = color === 'WHITE' ? 'black' : 'white';
      const running = !!(f & RUN);
      out.timerSync = {
        black: a, white: b, activeColor: active,
        deadline: running ? st + (active === 'black' ? a : b) * 1000 : null,
        serverTime: st, running,
      };
    } else if (f & TIMER) {
      out.timer = { black: a, white: b };
    } else {
      out.timer = null;
    }
    return out;
  }

  /**
   * Upstream `game:move2` (#522 follow-up): {x, y, moveId, crtt?} ⇄ [x, y, moveId, crtt?].
   * Anything that is not an array decodes to {} so the server rejects it as INVALID_COORDS.
   */
  function encodeMove(m) {
    const out = [m.x, m.y, m.moveId];
    if (m.crtt !== undefined) out.push(m.crtt);
    return out;
  }
  function decodeMove(arr) {
    if (!Array.isArray(arr)) return {};
    const out = { x: arr[0], y: arr[1], moveId: arr[2] };
    if (arr.length > 3) out.crtt = arr[3];
    return out;
  }

  return { encode, decode, encodeMove, decodeMove };
}));
