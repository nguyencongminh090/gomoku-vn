'use strict';
// Local development only. The two authorized snapshots stay in memory.
// Only board data enters the search runner. Never print game-level results.
process.env.LOG_LEVEL = 'error';
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { decodeMoves } = require('../server/db/moves-codec');
const { WALL_SECOND_MOVE_DISTANCE } = require('../server/engine/constants');
const { sequence, replay } = require('./accuracy-sequence');
const { decisions, contrastBounds } = require('./accuracy-sequence-report');
const { search } = require('./accuracy-search-check');
const { start } = require('./libgomo-spike/serve');
const { launch } = require('./v2-harness');

function additions(dir) {
  const data = execFileSync('python3', ['-c', `
import gzip, json, pathlib, sqlite3, sys
def load(day):
    path = pathlib.Path(sys.argv[1]) / f'gomoku-202612{day}T203001Z.db.gz'
    buf = bytearray(gzip.decompress(path.read_bytes()))
    assert buf[:16] == b'SQLite format 3\\0'
    buf[18:20] = bytes([1, 1])
    db = sqlite3.connect(':memory:')
    db.deserialize(buf)
    db.execute('pragma query_only=on')
    db.execute('pragma trusted_schema=off')
    assert db.execute('pragma quick_check').fetchall() == [('ok',)]
    return db
old = {r[0] for r in load(12).execute('select id from games')}
db = load(13)
db.create_function('fresh', 1, lambda k: k not in old)
rows = list(db.execute("""select walls, hex(data), move_count, reason, winner_color, rule_wall
from games join game_moves on game_id=id where fresh(id) and ended_at is not null
and board_size=19 and winning_rule='freestyle' and rule_portal=0 and move_count>0
and coalesce(portals,'[]')='[]' order by rule_wall,id"""))
assert len(rows) == 111
print(json.dumps(rows))
`, dir]);
  return JSON.parse(data).map(([walls, hex, n, reason, winner, wall]) => {
    const board = { boardSize: 19, walls: JSON.parse(walls || '[]') };
    assert.equal(!!board.walls.length, !!wall);
    const moves = decodeMoves(Buffer.from(hex, 'hex')).map(({ x,y,color }, i) => {
      assert.equal(color, i % 2 ? 'WHITE' : 'BLACK');
      return [x,y];
    });
    assert.equal(moves.length, n);
    const terminal = replay('freestyle', moves, board);
    assert.ok(['win','agreement','timeout','resign'].includes(reason));
    assert.equal(terminal, reason === 'win' ? { BLACK: 1, WHITE: 0 }[winner] : null);
    return { board, moves };
  });
}

function legal({ x,y }, prefix, board) {
  return [x,y].every(v => Number.isInteger(v) && v >= 0 && v < board.boardSize)
    && !board.walls.some(w => w.x === x && w.y === y)
    && !prefix.some(([a,b]) => x === a && y === b)
    && (!board.walls.length || prefix.length !== 0 ||
      board.walls.some(w => Math.max(Math.abs(x-w.x), Math.abs(y-w.y)) === 1))
    && (!board.walls.length || prefix.length !== 2 ||
      Math.max(Math.abs(x-prefix[0][0]), Math.abs(y-prefix[0][1])) >= WALL_SECOND_MOVE_DISTANCE);
}

async function run(page, variant, { moves, board }, budget) {
  let previous, id = null;
  const close = async () => {
    if (id !== null) await page.evaluate(id => window.spike.close(id), id);
  };
  try {
    const row = await sequence(variant, 'freestyle', moves, budget, true, async (method, prefix, nodes) => {
      if (previous !== method) {
        await close();
        id = await page.evaluate(async variant => (await window.spike.open({ variant, gomo: true })).id, variant);
        previous = method;
      }
      const result = await search(page, variant, 'freestyle', prefix, nodes, id, board);
      assert.ok(result.coord && legal(result.coord, prefix, board), 'Illegal engine move');
      return result;
    }, board);
    return decisions(row);
  } finally { await close(); }
}

async function controls(page, variant) {
  // Only the gap at (16,18) completes six. The third stone meets the wall distance rule.
  const moves = [[13,18],[0,0],[18,18],[2,0],[14,18],[4,0],[15,18],[6,0],[17,18],[8,0],[16,18]];
  for (const walls of [[], [{x:12,y:18}]]) {
    const board = { boardSize: 19, walls };
    assert.equal(replay('freestyle', moves, board), 1);
    const root = moves.slice(0,-1);
    const r = await search(page, variant, 'freestyle', root, 10000, null, board);
    assert.deepEqual(r.coord, { x:16,y:18 });
    assert.equal(r.black, 1);
  }
  // Reflect the same open four. Each wall removes one of two winning cells.
  for (const wallX of [13,18]) {
    const board = { boardSize: 19, walls: [{ x:wallX, y:18 }] };
    const first = wallX === 13 ? 14 : 17;
    const root = [[first,18],[1,0],[0,8],[3,0],[15,18],[5,0],[16,18],[7,0],[31-first,18],[9,0]];
    const x = 31 - wallX;
    assert.equal(replay('freestyle', [...root,[x,18]], board), 1);
    const result = await search(page, variant, 'freestyle', root, 10000, null, board);
    assert.deepEqual(result.coord, { x, y:18 });
    assert.equal(result.black, 1);
  }
}

function report(variant, layout, games, budget, elapsedMs, pilot) {
  const all = games.flat();
  const methods = ['consecutive','split','reference'];
  const common = all.filter(d => methods.every(m => d[m].loss !== null));
  const full = common.filter(d => methods.every(m => d[m].full));
  const mean = a => a.length ? +(a.reduce((s,x) => s+x,0)/a.length).toFixed(2) : null;
  function errors(group) {
    return methods.slice(0,2).map(m => {
      const e = group.map(d => d[m].loss - d.reference.loss);
      return [mean(e), mean(e.map(Math.abs))];
    });
  }
  const bounds = all.map(contrastBounds);
  console.log(JSON.stringify({ variant, layout, budget, elapsedMs, pilot, games: games.length, placements: all.length,
    available: methods.map(m => all.filter(d => d[m].loss !== null).length),
    common: common.length, errors: errors(common), full: full.length, fullErrors: errors(full),
    bounds: [0,1].map(i => mean(bounds.map(b => b[i]))) }));
}

function pilotGames(group) {
  // One whole game near each length quartile's midpoint. Preserve snapshot order for ties.
  const sorted = [...group].sort((a, b) => a.moves.length - b.moves.length);
  assert.ok(sorted.length >= 4);
  return [1, 3, 5, 7].map(k => sorted[Math.floor(k * sorted.length / 8)]);
}

function studyOptions(args) {
  const { values, positionals } = require('node:util').parseArgs({
    args, allowPositionals: true, options: { pilot: { type: 'boolean' }, nodes: { type: 'string', multiple: true } }
  });
  const [dir, groupName] = positionals;
  const [nodes = '10000', ...extra] = values.nodes || [];
  const budgets = values.pilot ? ['10000', '100000', '500000'] : ['10000', '100000', '5000000'];
  if (extra.length || !budgets.includes(nodes)) {
    throw Error('Specify --nodes once with one of ' + budgets.join(', '));
  }
  assert.ok(positionals.length <= 2 && !positionals.includes(''), 'Expected backup directory and optional group');
  if (groupName) assert.match(groupName, /^(single|multi)-(plain|wall)$/);
  return { dir, groupName, budget: Number(nodes), pilot: !!values.pilot };
}

async function runBatch(groups, pool, evaluate, complete) {
  const queue = groups.flatMap(({ layout, games }) => {
    const results = [];
    let remaining = games.length;
    return games.map((game, i) => ({
      game,
      finish(result) {
        results[i] = result;
        if (--remaining === 0) complete(layout, results);
      }
    }));
  });
  // Start long pilot games first to reduce idle pages at the end.
  if (groups.length > 1) queue.sort((a, b) => b.game.moves.length - a.game.moves.length);
  let cursor = 0;
  await Promise.all(pool.map(async page => {
    while (cursor < queue.length) {
      const { game, finish } = queue[cursor++];
      finish(await evaluate(page, game));
    }
  }));
}

async function main() {
  const { dir, groupName, budget, pilot } = studyOptions(process.argv.slice(2));
  const { ENGINE_BUILD_ID, ENGINE_FILES_DIR } = process.env;
  assert.equal(ENGINE_BUILD_ID, '3dc459855afc');
  const { server, port } = await start(0, join(ENGINE_FILES_DIR, ENGINE_BUILD_ID));
  let browser;
  try {
    browser = await launch('chromium');
    const parallel = pilot && !groupName;
    const pages = await Promise.all(Array.from({ length: parallel ? 6 : 4 }, async () => {
      const page = await browser.newPage();
      await page.goto('http://127.0.0.1:' + port);
      return page;
    }));
    for (const variant of ['single','multi']) await controls(pages[0], variant);
    console.log('19x19 overline and blocked-end controls passed');
    if (!dir) return;
    const games = additions(dir);
    async function study(variant, pool) {
      const groups = [];
      for (const wall of [false,true]) {
        const layout = wall ? 'wall' : 'plain';
        if (groupName && groupName !== variant + '-' + layout) continue;
        const frame = games.filter(g => !!g.board.walls.length === wall);
        assert.equal(frame.length, wall ? 87 : 24);
        groups.push({ layout, games: pilot ? pilotGames(frame) : frame });
      }
      // Preserve separate timings for full runs. Pilot layouts share a pool.
      for (const batch of parallel ? [groups] : groups.map(g => [g])) {
        const started = performance.now();
        await runBatch(batch, pool, (page, game) => run(page, variant, game, budget),
          (layout, results) => report(variant, layout, results, budget, Math.round(performance.now() - started), pilot));
      }
    }
    if (parallel) {
      await Promise.all([study('single', pages.slice(0,4)), study('multi', pages.slice(4))]);
    } else {
      await study('single', pages);
      await study('multi', pages.slice(0,2));
    }
  } finally {
    await browser?.close();
    server.close();
  }
}

module.exports = { legal, studyOptions, pilotGames, runBatch };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
