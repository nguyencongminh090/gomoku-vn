'use strict';
// Independent short proofs for synthetic 15x15 Standard and Freestyle decisions.
// No engine evaluations enter the proof. No player data or saved games.
process.env.LOG_LEVEL = 'error';
const assert = require('node:assert/strict');
const { GameEngine, BLACK, WHITE } = require('../server/managers/GameEngine');

const race = [[4,7],[4,9],[5,7],[5,9],[6,7],[6,9],[7,7],[7,9]];
const lost = [[4,7],[4,9],[5,7],[6,9],[6,7],[8,9],[7,7]];
const defense = [[4,7],[7,3],[5,7],[7,4],[6,7],[7,5],[7,2],[7,6]];
const cases = [
  ['miss', race, [1,1], 100],
  ['lost', lost, [3,7], 0],
  ['ignore', defense, [1,1], 100],
  ['block', defense, [7,7], 0],
  ['lose-both', lost, [1,1], 0],
  ['other-end', lost, [8,7], 0],
];
// A remote extra stone changes the mover. Verify each color separately.
const tactics = cases.flatMap(([name, root, played, expected]) => [
  [name, root, played, expected],
  [name + '-reverse', [[0,0], ...root], played, expected],
]);

function prove(rule, [name, root, played, expected]) {
  assert.ok(['freestyle', 'standard'].includes(rule));
  const players = ['BLACK', 'WHITE'].map(color => ({ userId: color, color }));
  const game = new GameEngine({ boardSize: 15, winningRule: rule, players });
  for (const [x,y] of root) {
    const move = game.makeMove(game.currentTurn, x, y);
    assert.ok(!move.error && !move.won && !move.draw);
  }
  const a = root.length % 2 ? WHITE : BLACK;
  const b = a === BLACK ? WHITE : BLACK;
  const empty = [];
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
    if (!game.board[y][x]) empty.push([x,y]);
  }
  function wins(color) {
    return empty.filter(([x,y]) => {
      if (game.board[y][x]) return false;
      game.board[y][x] = color;
      const won = !!game._checkWin(x, y, color);
      game.board[y][x] = 0;
      return won;
    });
  }
  // An immediate win takes precedence. Otherwise two distinct winning cells
  // survive any one blocking reply in either of these two rules.
  const own = wins(a);
  const threats = wins(b);
  function value([x,y]) {
    assert.equal(game.board[y][x], 0);
    game.board[y][x] = a;
    const result = game._checkWin(x,y,a) ? 1 : wins(b).length ? 0 : wins(a).length >= 2 ? 1 : null;
    game.board[y][x] = 0;
    return result;
  }
  let best;
  if (own.length) best = 1;
  else if (threats.length >= 2) best = 0;
  else {
    assert.equal(threats.length, 1);
    best = value(threats[0]); // Every other move permits the immediate win.
  }
  const actual = value(played);
  assert.ok(best !== null && actual !== null, name);
  assert.equal(100 * (best - actual), expected, name);
  return { best, actual, expected };
}

// Check both endpoints. A zero difference alone can mask two inverted values.
function verifyTrial(rows) {
  const pending = new Set();
  for (const variant of ['single', 'multi']) for (const rule of ['freestyle', 'standard']) {
    for (const [name] of tactics) pending.add([variant, rule, name].join('/'));
  }
  for (const { variant, rule, name, pairs } of rows) {
    const key = [variant, rule, name].join('/');
    assert.ok(pending.delete(key), key);
    const fixture = tactics.find(t => t[0] === name);
    const { best, actual, expected } = prove(rule, fixture);
    const black = v => fixture[1].length % 2 ? 1 - v : v;
    assert.deepEqual(pairs.map(p => p.nodes), [5000000, 2500000, 20000000], key);
    for (const { before, after, loss } of pairs) {
      assert.equal(before.black, black(best), key);
      assert.equal(after.black, black(actual), key);
      assert.equal(loss, expected, key);
    }
  }
  assert.deepEqual([...pending], []);
  console.log('Verified both endpoints and signed changes for', rows.length * 3, 'comparisons');
}

module.exports = { tactics, prove };
if (require.main === module) {
  for (const rule of ['freestyle', 'standard']) for (const t of tactics) prove(rule, t);
  console.log('Verified', tactics.length * 2, 'tactical decisions');
  if (process.argv[2]) {
    const lines = require('node:fs').readFileSync(process.argv[2], 'utf8').trim().split('\n');
    verifyTrial(lines.map(line => JSON.parse(line)));
  }
}
