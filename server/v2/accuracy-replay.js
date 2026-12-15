'use strict';
const { GameEngine, EMPTY } = require('../managers/GameEngine');
const { WALL_SECOND_MOVE_DISTANCE, ERR, EngineError } = require('../engine/constants');

// Replay by stone color. Placement ownership never changes the board or search perspective.
function replayEvidence(state, colors, placements) {
  const { boardSize, walls, portals, winningRule, moves } = state;
  const players = ['BLACK', 'WHITE'].map(color => ({ userId: color, color }));
  const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const firstMoveZones = [];
  const game = new GameEngine({ boardSize, walls, portals, winningRule, players, firstMoveZones });
  function emptyCells(test) {
    const cells = [];
    for (let y = 0; y < boardSize; y++) for (let x = 0; x < boardSize; x++) {
      if (game.board[y][x] === EMPTY && test({ x, y })) cells.push({ x, y });
    }
    return cells;
  }
  if (walls.length) firstMoveZones.push(...emptyCells(c => walls.some(w => distance(c, w) === 1)));
  const free = boardSize ** 2 - walls.length - 2 * portals.length;
  return moves.map(({ x, y }, i) => {
    const color = colors[i] ?? null;
    const skipped = !!walls.length && i === 0;
    let choices = free - i;
    if (skipped) choices = firstMoveZones.length;
    if (walls.length && i === 2) choices = emptyCells(c => distance(c, moves[0]) >= WALL_SECOND_MOVE_DISTANCE).length;
    const move = game.makeMove(players[i % 2].userId, x, y);
    if (move.error || (color !== null && move.color !== color)) throw new EngineError(ERR.BAD_STATE);
    const terminal = move.won ? Number(move.color === 'BLACK') : move.draw ? 0.5 : null;
    return { color, ...placements[i], choices, terminal, rule: winningRule, skipped };
  });
}
module.exports = { replayEvidence };
