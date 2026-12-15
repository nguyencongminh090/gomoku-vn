'use strict';
const { replayEvidence } = require('../v2/accuracy-replay');

const { replayMetadata } = require('../managers/opening-record');

function replay(coords, options = {}, ordinary = false) {
  const moves = coords.map(([x, y]) => ({ x, y }));
  const colors = moves.map((_, i) => i % 2 ? 'WHITE' : 'BLACK');
  const state = { moves, boardSize: 15, winningRule: 'standard', walls: [], portals: [], ...options };
  const { placements } = replayMetadata({ ...state, winning_rule: state.winningRule,
    moves: moves.map((m, i) => ({ ...m, color: colors[i] })), opening_record: ordinary ? 'ordinary' : null });
  return replayEvidence(state, colors, placements);
}

const line = [[1,1],[1,2],[2,1],[2,2],[3,1],[3,2],[4,1],[4,2],[5,1]];
test('unknown opening actors through ply five, normal turns thereafter, exact board win', () => {
  const rows = replay(line);
  expect(rows.map(r => r.actor)).toEqual([null,null,null,null,null,'WHITE','BLACK','WHITE','BLACK']);
  expect(rows.at(-1)).toMatchObject({ choices: 217, terminal: 1 });
  expect(rows.at(-2).terminal).toBeNull();
  expect(replay(line, {}, true)[0].actor).toBe('BLACK');
  expect(() => replay([...line, [5,2]])).toThrow();
  expect(replay([[10,10], ...line]).at(-1).terminal).toBe(0);
});
test('exact five and open ends use the recorded rule', () => {
  const overline = [...line.slice(0,8), [6,1], [8,3], [5,1]];
  expect(replay(overline).at(-1).terminal).toBeNull();
  expect(replay(overline, { winningRule: 'freestyle' }).at(-1).terminal).toBe(1);
  const blocked = [[1,1],[0,1],[2,1],[6,1],[3,1],[3,2],[4,1],[4,2],[5,1]];
  expect(replay(blocked, { winningRule: 'caro' }).at(-1).terminal).toBeNull();
});
test('count wall zones, blocked cells and third-ply distance', () => {
  const rows = replay([[1,1],[2,2],[5,1]], { walls: [{ x: 0, y: 0 }] });
  expect(rows.map(r => r.choices)).toEqual([3, 223, 200]);
  expect(rows[0]).toMatchObject({ actor: 'BLACK', skipped: true });
  expect(replay([[1,1]], { portals: [{ a: { x: 2, y: 2 }, b: { x: 3, y: 3 } }] })[0])
    .toMatchObject({ choices: 223, actor: 'BLACK' });
});
test('only remaining cell and verified draw', () => {
  const cells = Array.from({ length: 25 }, (_, i) => [i % 5, Math.floor(i / 5)]);
  [cells[0], cells[1]] = [cells[1], cells[0]];
  [cells[4], cells[3]] = [cells[3], cells[4]];
  expect(replay(cells, { boardSize: 5 }).at(-1)).toMatchObject({ choices: 1, terminal: .5 });
});
