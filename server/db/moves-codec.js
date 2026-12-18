'use strict';

/**
 * db/moves-codec.js — compact, lossless binary form of games.moves (F521).
 *
 * A move today is {"x":7,"y":7,"color":"BLACK","timestamp":1785810479147} (~57 B of JSON). Binary:
 *   byte 0     format version (1)
 *   varint     move count
 *   per move   2 bytes: [x | colorBit<<7] [y]      colorBit 1 = WHITE; the colour is stored, never inferred
 *                                                   from parity (Swap2 exists even if prod data happens to alternate)
 *              varint: timestamp - previous timestamp (ms; the first move is relative to 0, i.e. absolute)
 * Version 2 (preferred when every colour follows parity and x,y < 32) drops the colour and packs the cell into 10 bits:
 * 1.25 B + the timestamp varint. v1 stays readable. ≈ 3.5-4.25 B per move. decode() rebuilds objects with the exact key order {x,y,color,timestamp}, so
 * JSON.stringify(decode(encode(m))) === JSON.stringify(m): the API output stays byte-identical.
 *
 * encode() returns null for anything it cannot represent exactly (extra/missing/reordered keys, x>126, y>255, other
 * colours, non-integer or decreasing timestamps). Callers then keep the JSON only — never lossy.
 */

const { decodeMoves, VERSION, VERSION_ALT } = require('../../client-v2/src/shared/js/moves-decode');
const KEYS = ['x', 'y', 'color', 'timestamp'];

function pushVarint(out, n) {
  while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
  out.push(n);
}

/** v2 when every colour follows parity and x,y < 32 (prod: 2830/2830 games). Same exactness checks as v1. */
function encodeAlternating(moves) {
  const n = moves.length;
  const out = [VERSION_ALT];
  pushVarint(out, n);
  const cells = Buffer.alloc(Math.ceil(n * 10 / 8));
  const deltas = [];
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const m = moves[i];
    if (!m || typeof m !== 'object') return null;
    const keys = Object.keys(m);
    if (keys.length !== 4 || keys.some((k, j) => k !== KEYS[j])) return null;
    const { x, y, color, timestamp } = m;
    if (color !== (i % 2 ? 'WHITE' : 'BLACK')) return null;
    if (!Number.isInteger(x) || x < 0 || x > 31 || !Number.isInteger(y) || y < 0 || y > 31) return null;
    if (!Number.isSafeInteger(timestamp) || timestamp < prev) return null;
    const bit = i * 10;
    const v = (x << 5) | y;                       // 10 bits, written MSB first
    for (let b = 0; b < 10; b++) if (v & (1 << (9 - b))) cells[(bit + b) >> 3] |= 128 >> ((bit + b) & 7);
    pushVarint(deltas, timestamp - prev);
    prev = timestamp;
  }
  return Buffer.concat([Buffer.from(out), cells, Buffer.from(deltas)]);
}

/** @param {Array} moves  @returns {Buffer|null} */
function encodeMoves(moves) {
  if (!Array.isArray(moves)) return null;
  const alt = encodeAlternating(moves);
  if (alt) return alt;
  const out = [VERSION];
  pushVarint(out, moves.length);
  let prev = 0;
  for (const m of moves) {
    if (!m || typeof m !== 'object') return null;
    const keys = Object.keys(m);
    if (keys.length !== 4 || keys.some((k, i) => k !== KEYS[i])) return null;
    const { x, y, color, timestamp } = m;
    if (!Number.isInteger(x) || x < 0 || x > 126) return null;
    if (!Number.isInteger(y) || y < 0 || y > 255) return null;
    if (color !== 'BLACK' && color !== 'WHITE') return null;
    if (!Number.isSafeInteger(timestamp) || timestamp < prev) return null;
    out.push(x | (color === 'WHITE' ? 128 : 0), y);
    pushVarint(out, timestamp - prev);
    prev = timestamp;
  }
  return Buffer.from(out);
}

module.exports = { encodeMoves, decodeMoves, VERSION, VERSION_ALT };
