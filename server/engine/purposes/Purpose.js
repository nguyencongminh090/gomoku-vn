'use strict';
const clampInt = (v, lo, hi, d) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : d);

/** Base strategy. Subclass: config(ctx) → INFO map, search(ctx) → {nbest, deadlineMs}, parse(events, ctx) → result. */
class Purpose {
  get name() { throw new Error('abstract'); }
  authorize() {}
  config() { return {}; }
  search() { return { nbest: 1, deadlineMs: 10000 }; }
  parse() { throw new Error('abstract'); }
}

function playedMove(events) {
  return events.find((e) => e.kind === 'move')?.coord || null;
}

/** AnalysisResult (backend-design §11). The last completed block per PV index is final; earlier ones → history. */
function buildAnalysis(events, ctx) {
  const stm = ctx.stm;
  // Blocks arrive per iteration (PV 0..numpv-1). The final result is the last COMPLETE iteration: the last
  // iteration may hold only PV 0 (budget hit), and mixing depths would rank PVs inconsistently.
  const iters = [];
  let cur = new Map();
  for (const e of events) {
    if (e.kind !== 'pv') continue;
    if (e.index === 0 && cur.size) { iters.push(cur); cur = new Map(); }
    cur.set(e.index, e);
  }
  if (cur.size) iters.push(cur);
  const complete = iters.filter((m) => m.size === ([...m.values()][0].numpv || m.size));
  const finalIter = complete.length ? complete[complete.length - 1] : iters[iters.length - 1] || new Map();
  const byIdx = finalIter;
  const history = new Map();
  for (const m of complete) {
    if (m === finalIter) break;
    for (const [i, e] of m) (history.get(i) || history.set(i, []).get(i)).push(e);
  }
  const pvs = [...byIdx.values()].sort((a, b) => a.index - b.index).map((e, rank) => {
    return {
      rank, depth: e.depth, nodes: e.nodes, eval: e.eval, evalBlack: e.evalBlack,
      bar: e.bar, winrate: e.winrate, line: e.line,
      history: (history.get(e.index) || []).map((h) => ({ depth: h.depth, eval: h.eval.raw })),
    };
  });
  const last = [...byIdx.values()].pop();
  return {
    stm,
    played: playedMove(events),
    pvs,
    best: pvs[0] || null,
    stats: last ? { totalNodes: last.totalNodes, timeMs: last.timeMs, nps: last.nps } : null,
  };
}

module.exports = { Purpose, playedMove, buildAnalysis, clampInt };
