'use strict';
const { ENGINE_SCALING_FACTOR, MATE_BAR_VALUE } = require('./constants');

const count = (n) => Number.isSafeInteger(n) && n >= 0;
const cell = (c, size) => c && count(c.x) && c.x < size && count(c.y) && c.y < size;
const mates = new Map([['mateIn', 1], ['matedIn', -1], ['mateUnknown', 1], ['matedUnknown', -1]]);

/** Worker sends one detail candidate per event. Trust the job for board bounds and perspective. */
function readInfo(e, size, stm) {
  if (e?.type !== 'info' || e.sideToMove !== stm.toLowerCase()
    || !count(e.pvCount) || e.pvCount > 8 || !count(e.rank) || !e.rank || e.rank > e.pvCount
    || !count(e.depth) || !count(e.visits) || !count(e.nodes) || !count(e.elapsedMs)
    || !Array.isArray(e.pv) || !e.pv.length || !e.pv.every((c) => cell(c, size))) return null;
  const { kind, value } = e.score || {};
  const sign = mates.get(kind);
  const unknown = kind === 'mateUnknown' || kind === 'matedUnknown';
  if (kind === 'eval' ? !Number.isSafeInteger(value) : !sign || (!unknown && !count(value))) return null;
  const cp = sign ? null : value;
  const mateIn = sign && !unknown ? sign * value : null;
  const raw = sign ? (sign > 0 ? '+M' : '-M') + (unknown ? '*' : value) : String(value);
  const rate = e.winrate ?? (sign ? Number(sign > 0) : 1 / (1 + Math.exp(-cp / ENGINE_SCALING_FACTOR)));
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) return null;
  const f = stm === 'BLACK' ? 1 : -1;
  const evalBlack = {
    cp: cp === null ? null : f * cp, mateIn: mateIn === null ? null : f * mateIn,
    mateUnknown: unknown ? (f * sign > 0 ? '+M*' : '-M*') : null,
    winrate: f === 1 ? rate : 1 - rate,
  };
  const line = [];
  for (const { x, y } of e.pv) {
    const prev = line.at(-1);
    if (!prev || prev.x !== x || prev.y !== y) line.push({ x, y });
  }
  return {
    kind: 'pv', index: e.rank - 1, numpv: e.pvCount, depth: e.depth, nodes: e.visits,
    totalNodes: e.nodes, timeMs: e.elapsedMs, nps: e.elapsedMs ? Math.round(e.nodes * 1000 / e.elapsedMs) : null,
    eval: { raw, cp, mateIn, side: 'stm' }, evalBlack, winrate: rate, line,
    bar: sign ? f * sign * (MATE_BAR_VALUE - (unknown ? 0 : value)) : evalBlack.cp,
  };
}

const reasons = new Set(['nodes', 'time', 'managed', 'mate', 'singular', 'trivial', 'external', 'other']);

// Diagnostic client data only. Old builds have no final frame.
function readFinal(stats) {
  if (!count(stats?.totalNodes) || !count(stats.timeMs) || !reasons.has(stats.reason)) return null;
  const { totalNodes, timeMs, reason } = stats;
  return { totalNodes, timeMs, reason };
}

module.exports = { readInfo, readFinal, cell };
