'use strict';

// F523: the backup restore rehearsal must pass a good backup and fail loudly on a damaged one.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const Database = require('better-sqlite3');
const { encodeMoves } = require('../db/moves-codec');
const { verify, newestBackup } = require('../../scripts/verify-backup');

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-backup-test-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

function makeBackup(name, { games = 50, blob } = {}) {
  const dbPath = path.join(dir, 'src.db');
  fs.rmSync(dbPath, { force: true });
  const db = new Database(dbPath);
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE games (id TEXT PRIMARY KEY, pad TEXT);
    CREATE TABLE game_moves (game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE, data BLOB NOT NULL);`);
  db.prepare('INSERT INTO users (name) VALUES (?)').run('u');
  const moves = encodeMoves([{ x: 7, y: 7, color: 'BLACK', timestamp: 1 }, { x: 8, y: 7, color: 'WHITE', timestamp: 5 }]);
  for (let i = 0; i < games; i++) {
    db.prepare('INSERT INTO games VALUES (?, ?)').run(`g${i}`, 'x'.repeat(500));
    db.prepare('INSERT INTO game_moves VALUES (?, ?)').run(`g${i}`, blob && i === 0 ? blob : moves);
  }
  db.close();
  let raw = fs.readFileSync(dbPath);
  return (mutate) => {
    if (mutate) raw = mutate(raw);
    const out = path.join(dir, name);
    fs.writeFileSync(out, zlib.gzipSync(raw));
    return out;
  };
}

test('a good backup verifies OK with counts, and the temp restore is removed', async () => {
  const before = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('gomoku-verify-')).length;
  const r = await verify(makeBackup('gomoku-1.db.gz')());
  expect(r.errors).toEqual([]);
  expect(r.ok).toBe(true);
  expect(r.counts).toEqual({ users: 1, games: 50, game_moves: 50, moves: 100 });
  expect(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('gomoku-verify-')).length).toBe(before);
});

test('a truncated gzip fails', async () => {
  const file = makeBackup('gomoku-2.db.gz')();
  fs.truncateSync(file, Math.floor(fs.statSync(file).size / 2));
  const r = await verify(file);
  expect(r.ok).toBe(false);
});

test('a truncated database inside a valid gzip fails', async () => {
  const r = await verify(makeBackup('gomoku-3.db.gz')((raw) => raw.subarray(0, Math.floor(raw.length / 2))));
  expect(r.ok).toBe(false);
});

test('an undecodable game_moves BLOB fails', async () => {
  const r = await verify(makeBackup('gomoku-4.db.gz', { blob: Buffer.from([9, 9, 9]) })());
  expect(r.ok).toBe(false);
  expect(r.errors.join()).toMatch(/1 BLOB/);
});

test('a row count far below the last verified backup fails', async () => {
  const stateFile = path.join(dir, 'verify-state.json');
  expect((await verify(makeBackup('gomoku-5.db.gz')(), { stateFile })).ok).toBe(true);
  const r = await verify(makeBackup('gomoku-6.db.gz', { games: 10 })(), { stateFile });
  expect(r.ok).toBe(false);
  expect(r.errors.join()).toMatch(/games: 10 rows, was 50/);
});

test('newestBackup picks the latest timestamped name', () => {
  for (const f of ['gomoku-20261201T203001Z.db.gz', 'gomoku-20261202T203001Z.db.gz', 'avatars-x.tgz']) fs.writeFileSync(path.join(dir, f), '');
  expect(path.basename(newestBackup(dir))).toBe('gomoku-20261202T203001Z.db.gz');
});
