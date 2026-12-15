'use strict';
// Synthetic sequence only. No site, lease, database or game import.
const assert = require('node:assert/strict');
const { randomInt } = require('node:crypto');
const { join } = require('node:path');
const { launch } = require('./v2-harness');
const { start } = require('./libgomo-spike/serve');
const { search } = require('./accuracy-search-check');
const { GameEngine } = require('../server/managers/GameEngine');

const line = [[4,7],[4,9],[5,7],[5,9],[6,7],[6,9],[7,7],[7,9],[8,7]];
function replay(rule, moves, { boardSize = 15, walls = [] } = {}) {
  const firstMoveZones = walls.flatMap(({ x, y }) => [-1,0,1].flatMap(dx =>
    [-1,0,1].map(dy => ({ x: x + dx, y: y + dy }))))
    .filter(c => c.x >= 0 && c.y >= 0 && c.x < boardSize && c.y < boardSize);
  const players = ['BLACK', 'WHITE'].map(color => ({ userId: color, color }));
  const game = new GameEngine({ boardSize, winningRule: rule, players, walls, firstMoveZones });
  let terminal = null;
  for (const [i, [x,y]] of moves.entries()) {
    assert.equal(terminal, null);
    const move = game.makeMove(game.currentTurn, x, y);
    assert.ok(!move.error);
    if (move.won) terminal = i % 2 ? 0 : 1;
    if (move.draw) terminal = 0.5;
  }
  return terminal;
}

async function sequence(variant, rule, moves, budget, warm, evaluate, board = {}) {
  const terminal = replay(rule, moves, board);
  const order = ['consecutive', 'split', 'reference'];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const runs = {};
  for (const method of order) {
    const roots = [];
    const nodes = method === 'split' ? budget / 2 : method === 'reference' ? budget * 4 : budget;
    for (let i = 0; i < moves.length; i++) {
      // Replay skips the wall opening. No numeric value or budget transfer.
      roots.push(i === 0 && board.walls?.length ? { black: null, stats: null }
        : await evaluate(method, moves.slice(0, i), nodes));
      // Split repeats interior positions. Never share an estimate across its two half requests.
      if (method === 'split' && (i + 1 < moves.length || terminal === null)) {
        roots.push(await evaluate(method, moves.slice(0, i + 1), nodes));
      }
    }
    if (method === 'reference' && terminal === null) roots.push(await evaluate(method, moves, nodes));
    runs[method] = roots;
  }
  return { variant, rule, moves, budget, warm, order, runs, board };
}

async function main() {
  const { ENGINE_FILES_DIR, ENGINE_BUILD_ID } = process.env;
  assert.equal(ENGINE_BUILD_ID, '3dc459855afc');
  const budget = process.argv.includes('--fast-nodes') ? 5000000 : 100000;
  const { server, port } = await start(0, join(ENGINE_FILES_DIR, ENGINE_BUILD_ID));
  let browser;
  try {
    browser = await launch('chromium');
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + port);
    for (const variant of ['single', 'multi']) for (const rule of ['freestyle', 'standard']) {
      for (const warm of [true, false]) {
        const moves = process.argv.includes('--resignation') ? line.slice(0, 6) : line;
        let previous, id = null;
        const close = async () => {
          if (id !== null) await page.evaluate(id => window.spike.close(id), id);
        };
        try {
          const row = await sequence(variant, rule, moves, budget, warm, async (method, prefix, nodes) => {
            if (warm && previous !== method) {
              await close();
              id = await page.evaluate(async variant => (await window.spike.open({ variant, gomo: true })).id, variant);
              previous = method;
            }
            return search(page, variant, rule, prefix, nodes, id);
          });
          console.log(JSON.stringify({ build: ENGINE_BUILD_ID, ...row }));
        } finally { await close(); }
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }
}

module.exports = { sequence, line, replay };
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
