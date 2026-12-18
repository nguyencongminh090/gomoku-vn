'use strict';

// Lossless move history decoder shared by server/db/moves-codec.js and reconnect snapshots.
// Both versions consume a Uint8Array (Node Buffer also works).
const VERSION = 1;          // explicit colour bit per move, 2 bytes of cell
const VERSION_ALT = 2;      // colour implied by parity (BLACK on even index), cells bit-packed 10 bits (x,y < 32)
function readVarint(buf, pos) {
  let n = 0; let mul = 1;
  for (let i = 0; i < 8; i++) {
    if (pos.i >= buf.length) throw new Error('moves-codec: truncated varint');
    const b = buf[pos.i++];
    n += (b & 127) * mul;
    if (b < 128) return n;
    mul *= 128;
  }
  throw new Error('moves-codec: varint too long');
}

/** @param {Uint8Array} buf  @returns {Array<{x,y,color,timestamp}>} */
function decodeAlternating(buf) {
  const pos = { i: 1 };
  const n = readVarint(buf, pos);
  const cellBytes = Math.ceil(n * 10 / 8);
  if (pos.i + cellBytes > buf.length) throw new Error('moves-codec: truncated move');
  const base = pos.i;
  pos.i += cellBytes;
  if (n > buf.length - pos.i) throw new Error('moves-codec: truncated move');
  const moves = new Array(n);
  let ts = 0;
  for (let k = 0; k < n; k++) {
    let v = 0;
    for (let b = 0; b < 10; b++) { const bit = k * 10 + b; v = (v << 1) | ((buf[base + (bit >> 3)] >> (7 - (bit & 7))) & 1); }
    ts += readVarint(buf, pos);
    moves[k] = { x: v >> 5, y: v & 31, color: k % 2 ? 'WHITE' : 'BLACK', timestamp: ts };
  }
  if (pos.i !== buf.length) throw new Error('moves-codec: trailing bytes');
  return moves;
}

function decodeMoves(buf) {
  if (buf && buf[0] === VERSION_ALT) return decodeAlternating(buf);
  if (!buf || buf[0] !== VERSION) throw new Error('moves-codec: unknown format');
  const pos = { i: 1 };
  const n = readVarint(buf, pos);
  if (n > buf.length - pos.i) throw new Error('moves-codec: truncated move');
  const moves = new Array(n);
  let ts = 0;
  for (let k = 0; k < n; k++) {
    if (pos.i + 2 > buf.length) throw new Error('moves-codec: truncated move');
    const b0 = buf[pos.i++];
    const y = buf[pos.i++];
    ts += readVarint(buf, pos);
    moves[k] = { x: b0 & 127, y, color: b0 & 128 ? 'WHITE' : 'BLACK', timestamp: ts };
  }
  if (pos.i !== buf.length) throw new Error('moves-codec: trailing bytes');
  return moves;
}

module.exports = { decodeMoves, VERSION, VERSION_ALT };
