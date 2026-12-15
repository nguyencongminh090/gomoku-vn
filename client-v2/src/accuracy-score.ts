import type { Reading, Seat, Selection } from './engine-manager';

export const version = 'accuracy-v2';
export const budgets = {
  fast: { time: 5000, nodes: 5000000 },
  medium: { time: 30000, nodes: 10000000 },
  high: { time: 60000, nodes: 50000000 },
};
export type Gap = 'wall' | 'evidence' | 'pv' | 'counters' | 'external' | 'stop' | 'watchdog' | 'forced' | 'successor';
type Root = { value: number | null; gap?: Gap; early?: boolean };
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

function endpoint(r: Reading, first: Reading, { mode, preset }: Selection): Root {
  const { evidence: e, stats, winrateBlack: value } = r;
  if (!e || !['freestyle', 'standard', 'caro'].includes(e.rule) || e.rule !== first.evidence?.rule
      || !r.build || r.build !== first.build || !r.variant || r.variant !== first.variant
      || !count(e.choices) || !e.choices) return { value: null, gap: 'evidence' };
  if (e.skipped) return { value: null, gap: 'wall' };
  if (!stats || !count(stats.totalNodes) || !count(stats.timeMs)) return { value: null, gap: 'counters' };
  const { reason, totalNodes, timeMs } = stats;
  if (reason === 'external') return { value: null, gap: 'external' };
  const timed = reason === 'time' || reason === 'managed';
  const early = ['mate', 'singular', 'trivial'].includes(reason)
    || (mode === 'time' && timed && timeMs < budgets[preset].time);
  if (!early) {
    if (mode === 'nodes' && timed) return { value: null, gap: 'watchdog' };
    if (mode === 'nodes' ? reason !== 'nodes' : !timed) return { value: null, gap: 'stop' };
    if (mode === 'nodes' && totalNodes < budgets[preset].nodes) return { value: null, gap: 'counters' };
  }
  if (value == null || !Number.isFinite(value) || value < 0 || value > 1) return { value: null, gap: 'pv' };
  return { value, early };
}

export function scoreAccuracy(result: Selection & { readings: Reading[]; version?: string }) {
  const { readings } = result;
  const roots = readings.map(r => endpoint(r, readings[0]!, result));
  const moves = readings.map(({ evidence: e }, i) => {
    const before = roots[i]!;
    const color = e?.color;
    const eligible = !!e && count(e.choices) && e.choices >= 2 && (color === 'BLACK' || color === 'WHITE');
    const after: Root = roots[i + 1] ?? (e?.terminal != null && [0, .5, 1].includes(e.terminal)
      ? { value: e.terminal } : { value: null, gap: 'successor' });
    const reason: Gap | undefined = e?.choices === 1 ? 'forced' : !eligible ? 'evidence' : before.gap ?? after.gap;
    const gaps = reason ? [reason] : [];
    if (eligible && after.gap && after.gap !== reason) gaps.push(after.gap);
    const delta = !reason && before.value !== null && after.value !== null
      ? 100 * (color === 'BLACK' ? 1 : -1) * (before.value - after.value) : null;
    const beforeAssignment = result.version !== 'accuracy-v1' && e?.beforeAssignment === true;
    return { color, eligible, actor: e?.actor, beforeAssignment, personal: eligible && !beforeAssignment && !!e?.actor, gaps, delta,
      score: delta === null ? null : 100 - Math.max(0, delta), early: !!before.early || !!after.early };
  });
  function player(seat: Seat) {
    const own = moves.filter(m => m.personal && m.actor === seat);
    const n = own.length;
    const assessed = own.filter(m => m.score !== null).length;
    const sum = own.reduce((s, m) => s + (m.score ?? 0), 0);
    return { eligible: n, assessed, mean: assessed ? sum / assessed : null,
      low: n ? Math.floor(10 * sum / n) / 10 : null,
      high: n ? Math.ceil(10 * (sum + 100 * (n - assessed)) / n) / 10 : null };
  }
  return { roots, moves, ambiguous: moves.filter(m => m.eligible && !m.actor).length,
    players: { BLACK: player('BLACK'), WHITE: player('WHITE') } };
}
