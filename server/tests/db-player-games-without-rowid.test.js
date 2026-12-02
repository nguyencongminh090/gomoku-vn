'use strict';

// F520: migration 033 rebuilds player_games WITHOUT ROWID, drops the duplicate player_id index and runs ANALYZE.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { runMigrations } = require('../db/migrate');
const { upgradeLegacy } = require('../db/legacy-upgrade');

jest.mock('../utils/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const schemaSql = fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8');
const migDir = path.join(__dirname, '../db/migrations');
const upTo = (n) => {
  const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mig033-'));
  for (const f of fs.readdirSync(migDir)) if (/^\d+_/.test(f) && Number(f.slice(0, 3)) <= n) fs.copyFileSync(path.join(migDir, f), path.join(d, f));
  return d;
};
const run = (db, dir) => runMigrations(db, { dir, schemaSql, legacy: upgradeLegacy });

test('033 keeps every row, is WITHOUT ROWID, drops the redundant index, history plan uses the PK', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  const d32 = upTo(32);
  run(db, d32);
  const now = '2026-01-01T00:00:00.000Z';
  for (const id of ['u1', 'u2']) db.prepare("INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?,?,?,?,?)").run(id, id, 'x', id, now);
  for (let i = 0; i < 5; i++) {
    db.prepare("INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size, started_at) VALUES (?,?,?,?,?,?)").run('g' + i, 'r', 'a', 'b', 15, now);
    db.prepare('INSERT INTO player_games (player_id, game_id) VALUES (?,?)').run(i % 2 ? 'u1' : 'u2', 'g' + i);
  }
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name='idx_player_games_player_id'").get()).toBeTruthy();

  run(db, upTo(33));

  expect(db.prepare('SELECT COUNT(*) c FROM player_games').get().c).toBe(5);
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name='idx_player_games_player_id'").get()).toBeUndefined();
  expect(db.prepare("SELECT sql FROM sqlite_master WHERE name='player_games'").get().sql).toMatch(/WITHOUT ROWID/i);
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name='sqlite_stat1'").get()).toBeTruthy();
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT g.id FROM games g JOIN player_games pg ON pg.game_id=g.id WHERE pg.player_id='u1' ORDER BY g.started_at DESC LIMIT 100").all().map((r) => r.detail).join('\n');
  expect(plan).toMatch(/SEARCH pg USING PRIMARY KEY \(player_id=\?\)/);
  // ON DELETE CASCADE still works after the rebuild
  db.prepare("DELETE FROM games WHERE id='g1'").run();
  expect(db.prepare("SELECT COUNT(*) c FROM player_games WHERE game_id='g1'").get().c).toBe(0);
  expect(db.pragma('foreign_key_check')).toEqual([]);
});
