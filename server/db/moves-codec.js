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

const VERSION = 1;          // explicit colour bit per move, 2 bytes of cell
const VERSION_ALT = 2;      // colour implied by parity (BLACK on even index), cells bit-packed 10 bits (x,y < 32)
const KEYS = ['x', 'y', 'color', 'timestamp'];

function pushVarint(out, n) {
  while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
  out.push(n);
}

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

/** @param {Buffer|Uint8Array} buf  @returns {Array<{x,y,color,timestamp}>} */
function decodeAlternating(buf) {
  const pos = { i: 1 };
  const n = readVarint(buf, pos);
  const cellBytes = Math.ceil(n * 10 / 8);
  if (pos.i + cellBytes > buf.length) throw new Error('moves-codec: truncated move');
  const base = pos.i;
  pos.i += cellBytes;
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

module.exports = { encodeMoves, decodeMoves, VERSION, VERSION_ALT };
