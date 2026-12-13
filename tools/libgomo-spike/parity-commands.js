'use strict';
// Comparison A: JS JobFactory lines vs the units libgomo (gomo.wasm + rapfi-v3.ext profile) writes. No engine.
const { CASES } = require('./cases');
const { jsJob, libgomoCall } = require('./libgomo-map');
const { loadGomo } = require('./gomo-load');
const EQUIV = require('./equivalents.json');

const BLOCK_OPEN = new Set(['YXBOARD', 'BOARD', 'YXBLOCK']);

/** Lines -> units: BLOCK ... DONE collapses into one '\n'-joined unit (ADR-07). */
function toUnits(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (BLOCK_OPEN.has(lines[i])) {
      const j = lines.indexOf('DONE', i);
      out.push(lines.slice(i, j + 1).join('\n'));
      i = j;
    } else out.push(lines[i]);
  }
  return out;
}

/** One unit -> {bucket, key, val}. Buckets compare independently; order is checked separately. */
function classify(unit) {
  const [head, ...rest] = unit.split('\n');
  if (BLOCK_OPEN.has(head)) {
    const body = rest.slice(0, -1); // drop DONE
    if (head === 'YXBLOCK') return { bucket: 'block', val: body.join(' ') };
    const walls = body.filter((l) => l.endsWith(',3')).sort();
    const stones = body.filter((l) => !l.endsWith(',3'));
    const colours = stones.map((l) => l.split(',')[2]).join('');
    return { bucket: 'board', head, walls, stones, colours, stoneXY: stones.map((l) => l.split(',').slice(0, 2).join(',')), order: body.map((l) => (l.endsWith(',3') ? 'w' : 's')).join('') };
  }
  if (head === 'BEGIN') return { bucket: 'board', head, walls: [], stones: [], stoneXY: [], colours: '', order: '' };
  if (head === 'YXBLOCKRESET') return { bucket: 'blockreset', val: head };
  if (/^START /.test(head)) return { bucket: 'start', val: head };
  if (/^YXNBEST|^YXPLAYSELF|^YXOPPDIST/.test(head)) return { bucket: 'search', val: head };
  const m = /^INFO (\S+)(?: (.*))?$/.exec(head);
  if (m) {
    const key = m[1].toLowerCase();
    if (key === 'torus' || key === 'yxportal' || key === 'clearportals') return { bucket: 'shape', val: `INFO ${key.toUpperCase()}${m[2] ? ' ' + m[2] : ''}`, rawKey: m[1] };
    return { bucket: 'config', key, val: `${key} ${m[2]}`, rawKey: m[1] };
  }
  return { bucket: 'other', val: head };
}

function compareCase(c, lg) {
  const js = jsJob(c);
  const a = toUnits(js.lines).map(classify);
  const b = lg.units.map(classify);
  const diffs = []; // {tag, kind:'equivalent'|'GAP', detail}
  const add = (tag, kind, detail) => diffs.push({ tag, kind, detail });

  // config: compare as sets, case-folded
  const cfgA = new Map(a.filter((x) => x.bucket === 'config').map((x) => [x.key, x]));
  const cfgB = new Map(b.filter((x) => x.bucket === 'config').map((x) => [x.key, x]));
  for (const [k, x] of cfgA) {
    const y = cfgB.get(k);
    if (!y) {
      if (k === 'pondering' && x.val === 'pondering 0') add('pondering-default-0', 'equivalent', x.val);
      else if (k === 'style_margin') add('style-margin-missing', 'GAP', `JS sends INFO ${x.rawKey} ${x.val.split(' ')[1]}; profile has no option`);
      else add(`config-missing:${k}`, 'GAP', `JS ${x.val}; libgomo none`);
    } else if (x.val !== y.val) add(`config-differs:${k}`, 'GAP', `JS ${x.val}; libgomo ${y.val}`);
    else if (x.rawKey !== y.rawKey) add('info-key-case', 'equivalent', `${x.rawKey} / ${y.rawKey}`);
  }
  for (const [k, y] of cfgB) if (!cfgA.has(k)) add(`config-extra:${k}`, 'GAP', `libgomo sends ${y.val}; JS none`);

  // shape
  const shA = a.filter((x) => x.bucket === 'shape').map((x) => x.val);
  const shB = b.filter((x) => x.bucket === 'shape').map((x) => x.val);
  for (const v of shA.filter((v) => !shB.includes(v))) {
    if (v === 'INFO CLEARPORTALS') add('clearportals-dropped', 'equivalent', v);
    else add('shape-missing', 'GAP', `JS ${v}; libgomo none`);
  }
  for (const v of shB.filter((v) => !shA.includes(v))) add('shape-extra', 'GAP', `libgomo ${v}`);

  // START
  const sa = a.find((x) => x.bucket === 'start'); const sb = b.find((x) => x.bucket === 'start');
  if (!sb || sa.val !== sb.val) add('start-differs', 'GAP', `JS ${sa && sa.val}; libgomo ${sb && sb.val}`);

  // board
  const ba = a.find((x) => x.bucket === 'board'); const bb = b.find((x) => x.bucket === 'board');
  if (!bb && ba && !ba.walls.length && !ba.stones.length) add('empty-board-omitted', 'equivalent', 'libgomo sends no board for an empty position (live run must confirm the move)');
  else if (!bb) add('board-missing', 'GAP', 'libgomo sent no board');
  else {
    const empty = !ba.walls.length && !ba.stones.length;
    if (empty && bb.head === 'BEGIN') add('empty-board-begin', 'equivalent', 'YXBOARD DONE vs BEGIN');
    else if (ba.stoneXY.join('|') !== bb.stoneXY.join('|') || ba.walls.join('|') !== bb.walls.join('|')) add('board-content', 'GAP', `JS ${ba.walls}/${ba.stones}; libgomo ${bb.walls}/${bb.stones}`);
    else {
      add('yxboard-vs-board', 'equivalent', `${ba.head} vs ${bb.head}`);
      if (ba.colours !== bb.colours) add('stone-colour-relative', 'equivalent', `JS ${ba.colours} (black=1); libgomo ${bb.colours} (own=1)`);
      if (ba.walls.length && ba.order !== bb.order) add('walls-order', 'equivalent', `JS ${ba.order}; libgomo ${bb.order}`);
    }
  }

  // root exclusions (YXBLOCK)
  const ka = a.find((x) => x.bucket === 'block'); const kb = b.find((x) => x.bucket === 'block');
  if ((ka && ka.val) !== (kb && kb.val)) add('blocked-differs', 'GAP', `JS ${ka && ka.val}; libgomo ${kb && kb.val}`);

  // search command
  const qa = a.find((x) => x.bucket === 'search'); const qb = b.find((x) => x.bucket === 'search');
  if (qb && qa.val === qb.val) { if (qa.val !== 'YXNBEST 1') add('search-cmd', 'equal', qa.val); }
  else if (qa.val === 'YXNBEST 1') add('nbest-default-1', 'equivalent', qa.val);
  else add(`${qa.val.split(' ')[0].toLowerCase()}-differs`, 'GAP', `JS ${qa.val}; libgomo ${qb && qb.val}`);

  const status = diffs.some((d) => d.kind === 'GAP') ? 'GAP' : diffs.length ? 'equivalent' : 'equal';
  return { id: c.id, status, diffs, jsLines: js.lines, lgUnits: lg.units };
}

async function captureAll(cases = CASES) {
  const { mod, WorkerTransport, profileText } = await loadGomo();
  return cases.map((c) => {
    const call = libgomoCall(c);
    const units = [];
    const t = new WorkerTransport({ module: mod, profileText, sendCommand: (u) => { units.push(u); }, onEvent: () => {} });
    const res = [t.setRules(call.rules), t.setOptions(call.options), t.startSearch(call.position, call.limits)];
    t.destroy();
    return { units, res, call };
  });
}

async function runAll() {
  const caps = await captureAll();
  return CASES.map((c, i) => ({ ...compareCase(c, caps[i]), apiOk: caps[i].res.every((r) => r.ok) }));
}

module.exports = { toUnits, classify, compareCase, runAll, EQUIV };

if (require.main === module) {
  runAll().then((rows) => {
    for (const r of rows) {
      console.log(`${r.status.padEnd(10)} ${r.id}${r.apiOk ? '' : '  [API ERROR]'}`);
      for (const d of r.diffs) if (d.kind === 'GAP' || process.argv.includes('-v')) console.log(`    ${d.kind === 'GAP' ? 'GAP' : 'eq '} ${d.tag}: ${d.detail}`);
    }
    const n = (s) => rows.filter((r) => r.status === s).length;
    console.log(`\nequal ${n('equal')}  equivalent ${n('equivalent')}  GAP ${n('GAP')}  of ${rows.length}`);
    require('fs').mkdirSync(`${__dirname}/dist`, { recursive: true });
    require('fs').writeFileSync(`${__dirname}/dist/commands.json`, JSON.stringify(rows, null, 1));
  });
}
