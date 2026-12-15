'use strict';

jest.useFakeTimers();
jest.mock('better-sqlite3', () => {
  const SQLite = jest.requireActual('better-sqlite3');
  return function Memory() { return new SQLite(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../socket/state', () => ({
  timerMap: new Map(), broadcastLobbyUpdate: jest.fn(), broadcastRoomUpdate: jest.fn(),
  cleanupRoomTimer: jest.fn(), cleanupReadyTimer: jest.fn(),
}));

const database = require('../db/database');
const { db } = database;
const { GameEngine } = require('../managers/GameEngine');
const { handleGameEnd } = require('../socket/handlers/GameHandler');
const { openingRecord, replayMetadata } = require('../managers/opening-record');

function start(n, swap = true) {
  const players = ['a', 'b'].map((userId, i) => ({
    userId, displayName: 'Twin', isGuest: true, color: i ? 'WHITE' : 'BLACK',
  }));
  const e = new GameEngine({ roomId: 'r', boardSize: 15, ruleSwap2: swap, players });
  for (let x = 0; x < n; x++) {
    if (x === 3) expect(e.swap2Choice('b', 'place').ok).toBe(true);
    expect(e.placeOpeningStone(e.currentTurn, x, 7).ok).toBe(true);
  }
  return e;
}
function finish(e, noScore = false) {
  if (!e.result) e.resign('a');
  handleGameEnd({ to: () => ({ emit() {} }) }, {
    roomId: 'r', users: new Map(), gameState: e, scoreTable: {}, gameLog: [],
  }, { noScore });
  return database.getGameById(e.gameId);
}
function decode(row) {
  return replayMetadata({ ...row, moves: JSON.parse(row.moves), walls: [], portals: [] }, database);
}

test.each([
  [3, 'white', 'black', 'BBBWBWB'], [3, 'black', 'white', 'WWWWBWB'],
  [5, 'black', 'black', 'BBBWWWB'], [5, 'white', 'white', 'WWWBBWB'],
])('room round trip after %i, choice %s', (n, choice, suffix, expected) => {
  const e = start(n);
  expect(e.swap2Choice(e.currentTurn, choice).done).toBe(true);
  for (let x = n; x < 7; x++) expect(e.makeMove(e.currentTurn, x, 7).error).toBeUndefined();
  const row = finish(e);
  expect(row.opening_record).toBe(`swap2_${n}_${suffix}`);
  expect(JSON.parse(row.moves)).toEqual(e.moveHistory);
  const meta = decode(row);
  expect(meta.placements.map(m => m.actor[0]).join('')).toBe(expected);
  expect(meta.placements.filter(m => m.beforeAssignment)).toHaveLength(n);
  expect(db.prepare('SELECT count(*) n FROM game_moves WHERE game_id=?').get(e.gameId).n).toBe(1);
  db.prepare('DELETE FROM game_moves WHERE game_id=?').run(e.gameId);
  expect(decode(database.getGameById(e.gameId))).toEqual(meta);
});

test.each([0, 1, 2, 3, 4, 5])('pending at %i stones retains provisional seats', n => {
  const e = start(n);
  if (n % 2) e.handleTimeout(e.currentTurn);
  const row = finish(e);
  expect(row.opening_record).toBe('swap2_pending');
  expect(decode(row)).toMatchObject({ provisional: true, placements: Array.from({ length: n },
    (_, i) => ({ actor: i < 3 ? 'BLACK' : 'WHITE', beforeAssignment: true })) });
});

test('undo switches branches, replacement uses surviving history, binary only and no-score', () => {
  const ordinary = start(0, false);
  ordinary.makeMove('a', 0, 7);
  expect(finish(ordinary).opening_record).toBe('ordinary');
  const e = start(3);
  e.gameId = ordinary.gameId;
  e.swap2Choice('b', 'black');
  const undo = () => { e.requestUndo('a'); expect(e.acceptUndo('b').accepted).toBe(true); };
  undo();
  expect(openingRecord(e)).toBe('swap2_pending');
  e.swap2Choice('b', 'place');
  e.placeOpeningStone('b', 3, 7);
  e.placeOpeningStone('b', 4, 7);
  e.swap2Choice('a', 'white');
  expect(openingRecord(e)).toBe('swap2_5_white');
  undo(); undo(); undo(); undo();
  expect(e.openingPhase).toBe('p2choice');
  e.swap2Choice('b', 'white');
  process.env.DB_DROP_MOVES_JSON = '1';
  try {
    const row = finish(e);
    expect(row.opening_record).toBe('swap2_3_black');
    expect(db.prepare('SELECT moves FROM games WHERE id=?').get(e.gameId).moves).toBeNull();
    expect(decode(row).placements.every(m => m.beforeAssignment)).toBe(true);
  } finally { delete process.env.DB_DROP_MOVES_JSON; }
  expect(finish(start(2), true)).toBeUndefined();
});

test('inconsistent state saves NULL with no identifiers in the diagnostic', () => {
  const e = start(3);
  e.swap2Choice('b', 'white');
  e.playPhaseStartIndex = 5;
  expect(finish(e).opening_record).toBeNull();
  expect(require('../utils/logger').warn).toHaveBeenCalledWith('[Replay] Inconsistent opening state, saving without opening record');
});

test.each([
  { opening_record: 'swap2_5_white' }, { opening_record: 'bogus' }, { rule_wall: 1 },
  { portals: [{}] }, { winning_rule: 'renju' }, { moves: [{color:'WHITE'}, {}, {}] },
])('withhold disputed actors for %j', change => {
  const game = { moves: start(3).moveHistory, winning_rule: 'standard', walls: [], portals: [],
    opening_record: 'swap2_3_black', ...change };
  expect(replayMetadata(game).placements.every(p => !p.actor && !p.beforeAssignment)).toBe(true);
});
