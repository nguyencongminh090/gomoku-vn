'use strict';
// Comparison B: the 4 golden transcripts through the JS layer (EngineOutputParser + AnalysisPurpose) vs libgomo JSON events.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const { EngineOutputParser } = require(path.join(__dirname, 'vendor/legacy/server/engine/EngineOutputParser'));
const { defaultRegistry } = require(path.join(__dirname, 'vendor/legacy/server/engine/purposes'));
const { dedupeLine } = require(path.join(__dirname, 'vendor/legacy/server/engine/normalizer'));
const { replay } = require('./replay');

const FIX = path.join(root, 'server/tests/fixtures/engine');
const mv = (...xy) => xy.map(([x, y]) => ({ x, y }));
const FIXTURES = [
  { name: 'error-and-block', moves: [] },
  { name: 'mate-black-to-move', moves: mv([7, 7], [8, 8]) },
  { name: 'wall-portal-style1', moves: mv([7, 7], [8, 8]), layout: { blocked: [{ x: 0, y: 0 }], portals: [[{ x: 1, y: 1 }, { x: 13, y: 13 }]] } },
  { name: 'white-to-move', moves: mv([7, 7]) },
];
const FATAL_ERROR = '\nfatal regex="^ERROR"\n';

const key = (c) => (c ? `${c.x},${c.y}` : null);
const scoreBlack = (s) => (s.kind === 'eval' ? { cp: s.value, mate: null } : { cp: null, mate: s.kind === 'mateIn' ? s.value : s.kind === 'matedIn' ? -s.value : (s.kind === 'mateUnknown' ? '+M*' : '-M*') });

function jsSide(lines, moves) {
  const p = new EngineOutputParser();
  const events = lines.flatMap((l) => p.feed(l));
  const stm = moves.length % 2 === 0 ? 'BLACK' : 'WHITE';
  const a = defaultRegistry().get('analysis').parse(events, { stm });
  return {
    stm, errors: events.filter((e) => e.kind === 'error').map((e) => e.text),
    best: a.played && key(a.played),
    pvs: a.pvs.map((v) => ({
      rank: v.rank + 1, move: key(v.line[0]), ...(v.evalBlack.mateIn !== null ? { cp: null, mate: v.evalBlack.mateIn } : { cp: v.evalBlack.cp, mate: null }),
      winrateBlack: v.evalBlack.winrate, depth: v.depth, nodes: v.nodes, totalNodes: v.stats, pv: v.line.map(key),
    })),
    extras: a.pvs.map((v) => ({ seldepth: v.seldepth, drawrate: v.drawrate })),
  };
}

/** libgomo frame events -> iterations (rank 1 opens a new one); the last complete one is the result. */
function lgSide(events) {
  const frames = events.filter((e) => e.type === 'info' && e.pvCount !== undefined);
  const iters = []; let cur = [];
  for (const e of frames) {
    const c = e.candidates[0];
    if (c.rank === 1 && cur.length) { iters.push(cur); cur = []; }
    cur.push(e);
  }
  if (cur.length) iters.push(cur);
  const complete = iters.filter((m) => m.length === m[0].pvCount);
  const fin = complete.length ? complete[complete.length - 1] : iters[iters.length - 1] || [];
  const best = events.filter((e) => e.type === 'bestMove').pop();
  return {
    state: null, messages: events.filter((e) => e.type === 'message').map((e) => e.text),
    iterations: iters.length, best: best && key(best.coord),
    pvs: fin.map((e) => {
      const c = e.candidates[0]; const stmBlack = e.sideToMove === 'black';
      const s = scoreBlack(c.blackView.score);
      return { rank: c.rank, move: key(c.move), ...s, winrateBlack: stmBlack ? c.winrate : 1 - c.winrate, depth: e.depth, nodes: c.visits, totalNodes: e.nodes, pv: c.principalVariation.map(key), hasSeldepth: 'seldepth' in e, hasDrawrate: 'drawrate' in c || 'drawrate' in e };
    }),
  };
}

function jsIterations(lines) { return lines.filter((l) => l === 'INFO PV 0').length; }

async function compareFixture(fx) {
  const lines = fs.readFileSync(path.join(FIX, `${fx.name}.txt`), 'utf8').split('\n').filter(Boolean);
  const position = { width: 15, height: 15, moves: fx.moves, ...(fx.layout ? { layout: fx.layout } : {}) };
  const js = jsSide(lines, fx.moves);
  const plain = await replay(lines, position);
  const fatal = await replay(lines, position, { profileSuffix: FATAL_ERROR });
  const lg = lgSide(plain.events);
  const diffs = [];
  const d = (tag, detail) => diffs.push({ tag, detail });
  if (js.best !== lg.best) d('best-move', `JS ${js.best}; libgomo ${lg.best}`);
  if (js.pvs.length !== lg.pvs.length) d('pv-count', `JS ${js.pvs.length}; libgomo ${lg.pvs.length}`);
  js.pvs.forEach((a, i) => {
    const b = lg.pvs[i]; if (!b) return;
    for (const k of ['rank', 'move', 'cp', 'mate', 'depth', 'nodes']) if (a[k] !== b[k]) d(`pv${i}.${k}`, `JS ${a[k]}; libgomo ${b[k]}`);
    if (Math.abs(a.winrateBlack - b.winrateBlack) > 1e-6) d(`pv${i}.winrateBlack`, `JS ${a.winrateBlack}; libgomo ${b.winrateBlack}`);
    if (a.pv.join(' ') !== b.pv.join(' ')) d(`pv${i}.line`, `JS ${a.pv.length} cells (deduped); libgomo ${b.pv.length} cells`);
  });
  if (lg.pvs[0] && !lg.pvs[0].hasSeldepth) d('seldepth-not-exposed', 'JS keeps SELDEPTH; libgomo info event has no seldepth');
  if (lg.pvs[0] && !lg.pvs[0].hasDrawrate) d('drawrate-not-exposed', 'JS keeps DRAWRATE/PRIOR/STDEV/SPEED; libgomo info event has none of them');
  const errs = { js: js.errors, plainMessages: lg.messages.filter((m) => /^ERROR/.test(m)), plainState: plain.state, fatalState: fatal.state, fatalEvents: fatal.events.filter((e) => e.type === 'error').length };
  if (js.errors.length) {
    if (errs.plainState === 'desynced') d('error-state-ok', 'desynced without a fatal profile line');
    else d('error-not-fatal', `ERROR line gives state ${errs.plainState}; with fatal regex="^ERROR" -> ${errs.fatalState}`);
  }
  return { fixture: fx.name, side: js.stm, jsBest: js.best, lgBest: lg.best, iterations: { js: jsIterations(lines), lg: lg.iterations }, pvs: js.pvs.length, errs, diffs };
}

async function runAll() { const out = []; for (const fx of FIXTURES) out.push(await compareFixture(fx)); return out; }
module.exports = { runAll, compareFixture, lgSide, jsSide, FATAL_ERROR, FIXTURES };

if (require.main === module) {
  runAll().then((rows) => {
    for (const r of rows) {
      console.log(`${r.diffs.length ? 'DIFF' : 'SAME'} ${r.fixture} stm=${r.side} best js=${r.jsBest} lg=${r.lgBest} iterations js=${r.iterations.js} lg=${r.iterations.lg} pvs=${r.pvs}`);
      for (const d of r.diffs) console.log(`    ${d.tag}: ${d.detail}`);
    }
    fs.mkdirSync(`${__dirname}/dist`, { recursive: true });
    fs.writeFileSync(`${__dirname}/dist/events.json`, JSON.stringify(rows, null, 1));
  });
}

/** Synthetic: every EVAL becomes '+M*' (mate of unknown length). Records how each side represents it. */
async function mateUnknown() {
  const lines = fs.readFileSync(path.join(FIX, 'white-to-move.txt'), 'utf8').split('\n').filter(Boolean).map((l) => (/^INFO EVAL /.test(l) ? 'INFO EVAL +M*' : l));
  const moves = mv([7, 7]);
  let js; let jsErr = null;
  try { js = jsSide(lines, moves); } catch (e) { jsErr = String(e); }
  const lg = lgSide((await replay(lines, { width: 15, height: 15, moves })).events);
  return { jsError: jsErr, jsFirst: js && { cp: js.pvs[0].cp, mate: js.pvs[0].mate, winrateBlack: js.pvs[0].winrateBlack }, lgFirst: { cp: lg.pvs[0].cp, mate: lg.pvs[0].mate } };
}
module.exports.mateUnknown = mateUnknown;
if (require.main === module) mateUnknown().then((r) => console.log('mateUnknown', JSON.stringify(r)));
