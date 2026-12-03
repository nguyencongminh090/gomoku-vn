'use strict';

/**
 * room-snapshot.js — F525 graceful drain: turn live rooms (ongoing games only) into JSON and back.
 *
 * Not GameEngine.serialize(): that is the client view and leaves out actedBy, offers, opening stacks,
 * absence budgets… A restore must continue the SAME game (same gameId — the game record / rating key),
 * so the engine's own fields are dumped and assigned back onto a freshly built engine.
 *
 * encode() accepts plain objects, arrays, Set, Map and primitives only. Anything else (a Timeout, a
 * class instance, a function) throws, and buildSnapshot() skips that room: a half-restored game is worse
 * than ROOM_GONE.
 */

const fs = require('fs');
const path = require('path');
const { GameEngine } = require('./GameEngine');

const VERSION = 1;
// Rebuilt by the GameEngine constructor from `portals`.
const ENGINE_SKIP = new Set(['_portalMap']);
// Room fields that hold transient per-process state.
const ROOM_RESET = { _timeRequestPending: null };

function encode(v, at = '$') {
  if (v === null || v === undefined) return v === undefined ? undefined : null;
  const t = typeof v;
  if (t === 'string' || t === 'boolean') return v;
  if (t === 'number') return Number.isFinite(v) ? v : null;
  if (t !== 'object') throw new Error(`room-snapshot: ${t} at ${at}`);
  if (v instanceof Set) return { __t: 'Set', v: [...v].map((x, i) => encode(x, `${at}<${i}>`)) };
  if (v instanceof Map) return { __t: 'Map', v: [...v].map(([k, x]) => [encode(k, `${at}.key`), encode(x, `${at}[${k}]`)]) };
  if (Array.isArray(v)) return v.map((x, i) => encode(x, `${at}[${i}]`));
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) throw new Error(`room-snapshot: ${proto && proto.constructor && proto.constructor.name} at ${at}`);
  const o = {};
  for (const k of Object.keys(v)) {
    const x = encode(v[k], `${at}.${k}`);
    if (x !== undefined) o[k] = x;
  }
  return o;
}

function decode(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(decode);
  if (v.__t === 'Set' && Array.isArray(v.v)) return new Set(v.v.map(decode));
  if (v.__t === 'Map' && Array.isArray(v.v)) return new Map(v.v.map(([k, x]) => [decode(k), decode(x)]));
  const o = {};
  for (const k of Object.keys(v)) o[k] = decode(v[k]);
  return o;
}

/** The engine's own fields (minus derived ones), encoded. */
function encodeEngine(engine) {
  const o = {};
  for (const k of Object.keys(engine)) if (!ENGINE_SKIP.has(k)) o[k] = engine[k];
  return encode(o, 'engine');
}

/** A GameEngine with exactly the saved fields: built from the same setup (portal map), then overwritten. */
function decodeEngine(data) {
  const f = decode(data);
  const engine = new GameEngine({
    roomId: f.roomId,
    boardSize: f.boardSize,
    players: (f.players || []).map((p) => ({ ...p })),
    walls: f.walls,
    portals: f.portals,
    firstMoveZones: f.firstMoveZones,
    winningRule: f.settings && f.settings.winningRule,
    ruleSwap2: f.ruleSwap2,
    openingRule: f.openingRule,
  });
  for (const k of Object.keys(f)) if (!ENGINE_SKIP.has(k)) engine[k] = f[k];
  return engine;
}

/** Ongoing games only (owner decision 2026-12-03). */
function isSnapshottable(room) {
  return !!(room && room.gameState && room.gameState.status === 'ongoing');
}

/**
 * @param {Iterable<object>} rooms  RoomManager rooms
 * @param {Map<string, object>} timerMap  roomId → TimerManager
 * @param {{now?: number, onSkip?: function(string, Error)}} [opts]
 */
function buildSnapshot(rooms, timerMap, opts = {}) {
  const out = [];
  for (const room of rooms) {
    if (!isSnapshottable(room)) continue;
    try {
      const { gameState, ...rest } = room;
      const timer = timerMap.get(room.roomId);
      out.push({
        room: encode({ ...rest, ...ROOM_RESET }, `room ${room.roomId}`),
        engine: encodeEngine(gameState),
        timer: timer ? {
          black: timer.black, white: timer.white, activeColor: timer.activeColor,
          blackPlayerId: timer.blackPlayerId, whitePlayerId: timer.whitePlayerId,
        } : null,
      });
    } catch (err) {
      if (opts.onSkip) opts.onSkip(room.roomId, err);
    }
  }
  return { v: VERSION, savedAt: opts.now || Date.now(), rooms: out };
}

/** One entry back to a live room object (gameState attached). */
function restoreEntry(entry) {
  const room = decode(entry.room);
  room.gameState = decodeEngine(entry.engine);
  return { room, timer: entry.timer || null };
}

/** Synchronous on purpose: called from SIGTERM, and pm2 SIGKILLs ~1.6 s later. tmp + rename = never half a file. */
function writeSnapshotFile(file, snapshot) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, JSON.stringify(snapshot));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

/**
 * Read once, always delete (a snapshot must never be applied twice). Null when missing, unparseable,
 * another version, or older than ttlMs.
 * @returns {{snapshot: object|null, reason: string}}
 */
function takeSnapshotFile(file, { now = Date.now(), ttlMs }) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { snapshot: null, reason: err.code === 'ENOENT' ? 'none' : 'unreadable' };
  }
  try { fs.unlinkSync(file); } catch (_) { /* already gone */ }
  let snap;
  try { snap = JSON.parse(raw); } catch (_) { return { snapshot: null, reason: 'unparseable' }; }
  if (!snap || snap.v !== VERSION || !Array.isArray(snap.rooms)) return { snapshot: null, reason: 'version' };
  if (!(typeof snap.savedAt === 'number' && now - snap.savedAt <= ttlMs && now >= snap.savedAt - 5000)) return { snapshot: null, reason: 'stale' };
  return { snapshot: snap, reason: 'ok' };
}

module.exports = {
  VERSION, encode, decode, encodeEngine, decodeEngine, isSnapshottable,
  buildSnapshot, restoreEntry, writeSnapshotFile, takeSnapshotFile,
};
