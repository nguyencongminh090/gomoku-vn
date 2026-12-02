'use strict';

// F521: saveGame dual-writes game_moves; getGameById prefers it and falls back to the JSON; boot backfill is idempotent.
jest.useFakeTimers();
jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const database = require('../db/database');
const { backfillGameMoves } = require('../db/moves-backfill');
const { encodeMoves } = require('../db/moves-codec');

const A = { id: 'u-a', name: 'A', color: 'BLACK', isGuest: false };
const B = { id: 'u-b', name: 'B', color: 'WHITE', isGuest: false };
const moves = (n) => Array.from({ length: n }, (_, i) => ({ x: i % 15, y: (i * 2) % 15, color: i % 2 ? 'WHITE' : 'BLACK', timestamp: 1700000000000 + i * 3000 }));
const game = (id, moveHistory) => ({
  gameId: id, roomId: '#R', players: [A, B], result: { winner: A.id, reason: 'normal' }, boardSize: 15, ruleWall: false, rulePortal: false,
  moveHistory, walls: [], portals: [], startedAt: '2026-01-01T00:00:00.000Z', endedAt: '2026-01-01T00:10:00.000Z',
});
const sql = (q, ...a) => database.db.prepare(q).all(...a);

beforeAll(() => {
  for (const u of [A, B]) database.db.prepare('INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?,?,?,?,?)').run(u.id, u.id, 'h', u.name, 'x');
});

test('saveGame writes JSON + binary + move_count; getGameById returns the identical JSON string', () => {
  const m = moves(31);
  database.saveGame(game('g1', m));
  expect(sql('SELECT move_count, moves FROM games WHERE id=?', 'g1')[0]).toEqual({ move_count: 31, moves: JSON.stringify(m) });
  const bin = sql('SELECT data FROM game_moves WHERE game_id=?', 'g1')[0].data;
  expect(bin.length).toBeLessThan(JSON.stringify(m).length / 8);
  expect(database.getGameById('g1').moves).toBe(JSON.stringify(m));
});

test('saving the same game id again replaces the binary copy (REPLACE cascade)', () => {
  database.saveGame(game('g2', moves(3)));
  database.saveGame(game('g2', moves(5)));
  expect(sql('SELECT COUNT(*) c FROM game_moves WHERE game_id=?', 'g2')[0].c).toBe(1);
  expect(JSON.parse(database.getGameById('g2').moves)).toHaveLength(5);
});

test('moves the codec cannot represent stay JSON-only and still read back', () => {
  const odd = [{ x: 1, y: 1, color: 'BLACK', timestamp: null }];
  database.saveGame(game('g3', odd));
  expect(sql('SELECT COUNT(*) c FROM game_moves WHERE game_id=?', 'g3')[0].c).toBe(0);
  expect(database.getGameById('g3').moves).toBe(JSON.stringify(odd));
});

test('deleting a game removes its binary copy (cascade)', () => {
  database.saveGame(game('g4', moves(2)));
  database.db.prepare('DELETE FROM player_games WHERE game_id=?').run('g4');
  database.db.prepare('DELETE FROM games WHERE id=?').run('g4');
  expect(sql('SELECT COUNT(*) c FROM game_moves WHERE game_id=?', 'g4')[0].c).toBe(0);
});

test('backfill fills legacy JSON-only rows once, skips unrepresentable ones (legacy-odd and the earlier g3), and is idempotent', () => {
  const ins = database.db.prepare("INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size, moves, started_at) VALUES (?, 'r', 'a', 'b', 15, ?, 'x')");
  ins.run('legacy1', JSON.stringify(moves(10)));
  ins.run('legacy2', JSON.stringify(moves(0)));
  ins.run('legacy-odd', JSON.stringify([{ x: 1, y: 1 }]));
  const first = backfillGameMoves(database.db, { batch: 2 });
  expect(first).toEqual({ written: 2, skipped: 2 });
  expect(backfillGameMoves(database.db)).toEqual({ written: 0, skipped: 2 });
  expect(database.getGameById('legacy1').moves).toBe(JSON.stringify(moves(10)));
  expect(database.getGameById('legacy-odd').moves).toBe(JSON.stringify([{ x: 1, y: 1 }]));
  expect(encodeMoves(moves(10)).equals(sql('SELECT data FROM game_moves WHERE game_id=?', 'legacy1')[0].data)).toBe(true);
});

describe('contract step (DB_DROP_MOVES_JSON=1)', () => {
  const { dropMovesJson } = require('../db/moves-backfill');
  afterEach(() => { delete process.env.DB_DROP_MOVES_JSON; });

  test('flag off (default): JSON is still written', () => {
    database.saveGame(game('c1', moves(4)));
    expect(sql('SELECT moves FROM games WHERE id=?', 'c1')[0].moves).toBe(JSON.stringify(moves(4)));
  });

  test('flag on: new game stores the binary copy only, reads and move_count still work', () => {
    process.env.DB_DROP_MOVES_JSON = '1';
    database.saveGame(game('c2', moves(6)));
    expect(sql('SELECT moves, move_count FROM games WHERE id=?', 'c2')[0]).toEqual({ moves: null, move_count: 6 });
    expect(database.getGameById('c2').moves).toBe(JSON.stringify(moves(6)));
  });

  test('flag on: a game the codec cannot encode keeps its JSON', () => {
    process.env.DB_DROP_MOVES_JSON = '1';
    const odd = [{ x: 1, y: 1, color: 'BLACK', timestamp: null }];
    database.saveGame(game('c3', odd));
    expect(database.getGameById('c3').moves).toBe(JSON.stringify(odd));
  });

  test('dropMovesJson NULLs only rows with a verified BLOB, and is idempotent', () => {
    // c1 has JSON + BLOB; legacy-odd has JSON only; tamper one BLOB so verification must refuse it
    database.saveGame(game('c4', moves(3)));
    database.db.prepare('UPDATE game_moves SET data = ? WHERE game_id = ?').run(encodeMoves(moves(2)), 'c4');
    const r = dropMovesJson(database.db, { batch: 3 });
    expect(r.kept).toBeGreaterThanOrEqual(1); // c4's BLOB no longer matches its JSON
    expect(sql('SELECT moves FROM games WHERE id=?', 'c4')[0].moves).not.toBeNull();
    expect(sql('SELECT moves FROM games WHERE id=?', 'c1')[0].moves).toBeNull();
    expect(sql('SELECT moves FROM games WHERE id=?', 'legacy-odd')[0].moves).not.toBeNull();
    expect(database.getGameById('c1').moves).toBe(JSON.stringify(moves(4)));
    expect(dropMovesJson(database.db).dropped).toBe(0);
  });
});
