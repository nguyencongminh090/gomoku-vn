'use strict';
// Detail frame as sent by the Worker. Individual golden cases override fields below.
const info = (fields = {}) => ({
  type: 'info', sideToMove: 'white', pvCount: 1, depth: 12, nodes: 3303, elapsedMs: 3,
  rank: 1, score: { kind: 'eval', value: -92 }, visits: 1194, winrate: 0.331776,
  pv: [{ x: 6, y: 7 }, { x: 9, y: 9 }], ...fields,
});
const move = (x, y) => ({ kind: 'move', coord: { x, y } });
module.exports = { info, move };
