'use strict';

const { snapshotFor, emitJoined } = require('../socket/snapshot');
const { decodeMoves } = require('../db/moves-codec');
const modern = { handshake: { auth: { snapshot: 1 } } };
const board = [[-2, -1, 0], [1, 2, 0], [0, 0, 0]];
const game = { board, boardSize: 3, moveHistory: [], timerSync: { deadline: 123 } };

test.each([undefined, 0, '1', 2])('legacy or unknown capability %s keeps JSON', snapshot => {
  expect(snapshotFor({ handshake: { auth: { snapshot } } }, game)).toBe(game);
});

test('unsupported moves and future cell types fall back without losing data', () => {
  for (const state of [{ ...game, moveHistory: [{ x: 0, y: 1, color: 'BLACK' }] },
    { ...game, board: [[5]], boardSize: 1 }]) expect(snapshotFor(modern, state)).toBe(state);
});

test.each([0, 1, 100, 225])('round-trip %i moves without changing the source or clock', count => {
  const moveHistory = Array.from({ length: count }, (_, i) => ({
    x: i % 15, y: Math.floor(i / 15), color: i % 2 ? 'WHITE' : 'BLACK', timestamp: 1785810479147 + i * 4321,
  }));
  const cells = Array.from({ length: 15 }, (_, y) => Array.from({ length: 15 }, (_, x) =>
    y * 15 + x < count ? 1 + (y * 15 + x) % 2 : 0));
  const gameState = { ...game, board: cells, boardSize: 15, moveHistory, moveCount: count };
  const emit = jest.fn();
  emitJoined({ ...modern, emit }, { gameState, roomId: 'test' });
  const [event, payload] = emit.mock.calls[0];
  expect(event).toBe('room:joined');
  const compact = payload.gameState;
  expect(compact.board).toHaveLength(225);
  expect(Array.from(compact.board, c => Number(c) - 2)).toEqual(cells.flat());
  expect(decodeMoves(Buffer.from(compact.moveHistory, 'base64'))).toEqual(moveHistory);
  expect(compact.timerSync).toEqual(game.timerSync);
  expect(gameState.moveHistory).toBe(moveHistory);
  if (count >= 100) expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(gameState).length / 5);
});

test('independent cells, explicit non-alternating colours and timestamps', () => {
  const moveHistory = [0, 1].map(x => ({ x, y: 1, color: 'WHITE', timestamp: 44 }));
  const state = snapshotFor(modern, { ...game, moveHistory });
  expect(state.board).toBe('012342222');
  expect(decodeMoves(Buffer.from(state.moveHistory, 'base64'))).toEqual(moveHistory);
});
