'use strict';
const { AnalysisPurpose } = require('./AnalysisPurpose');
const { EngineError, ERR } = require('../constants');

const presets = { fast: [5000, 5000000], medium: [30000, 10000000], high: [60000, 50000000] };

function budget(mode, preset) {
  if (typeof preset !== 'string' || !Object.hasOwn(presets, preset)) return null;
  const [time, nodes] = presets[preset];
  // Node searches still need a watchdog on slow devices. Report a short search separately.
  if (mode === 'nodes') return { maxNodes: nodes, turnTimeMs: 300000 };
  if (mode === 'time') return { turnTimeMs: time };
  return null;
}

class AccuracyPurpose extends AnalysisPurpose {
  get name() { return 'accuracy'; }
  authorize(ctx) {
    if (!budget(ctx.mode, ctx.preset)) throw new EngineError(ERR.BAD_REQUEST);
  }
  config(ctx) {
    return { ...super.config(ctx), MAX_NODE: budget(ctx.mode, ctx.preset).maxNodes };
  }
  parse(events, ctx) {
    const result = super.parse(events, ctx);
    const stats = events.find(e => e.kind === 'move')?.finalStats ?? null;
    const limits = budget(ctx.mode, ctx.preset);
    // A watchdog is an interrupted run. Do not replace a completed result with partial work.
    if (ctx.mode === 'nodes' && ['time', 'managed', 'external'].includes(stats?.reason)) {
      throw new EngineError(ERR.TIMEOUT);
    }
    // A final frame cannot precede the PV it is supposed to account for.
    if (stats && result.stats && (stats.totalNodes < result.stats.totalNodes || stats.timeMs < result.stats.timeMs)) {
      return { ...result, stats: null, reached: false };
    }
    const reached = ctx.mode === 'nodes'
      ? stats?.reason === 'nodes' && stats.totalNodes >= limits.maxNodes
      : ['time', 'managed'].includes(stats?.reason) && stats.timeMs >= limits.turnTimeMs;
    return { ...result, stats, reached };
  }
  search(ctx) { return { nbest: 1, constrained: true, deadlineMs: budget(ctx.mode, ctx.preset).turnTimeMs }; }
}

module.exports = { AccuracyPurpose, budget };
