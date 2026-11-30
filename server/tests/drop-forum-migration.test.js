'use strict';

// Migration 030: drop retired forum tables and clear /forum news links.
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

jest.mock('../utils/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

describe('030_drop_forum migration', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drop-forum-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  test('drops forum tables on a fresh database', () => {
    process.env.GOMOKU_DB_PATH = path.join(tmp, 'fresh.db');
    let db;
    jest.isolateModules(() => { ({ db } = require('../db/connection')); });
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'forum%'").all();
    expect(tables).toEqual([]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    db.close();
    delete process.env.GOMOKU_DB_PATH;
  });

  test('drops populated forum tables and clears /forum links in news while keeping other news links', () => {
    const dbPath = path.join(tmp, 'existing.db');
    const schemaSql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    const migSql = fs.readFileSync(path.join(__dirname, '..', 'db', 'migrations', '030_drop_forum.sql'), 'utf8');

    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
    db.exec(schemaSql);
    const T = '2026-11-30T00:00:00.000Z';
    db.prepare("INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES ('u1','u1','x','U1',?)").run(T);
    db.prepare("INSERT INTO forum_threads (id, category, author_id, title, body, created_at, last_post_at) VALUES ('t1','general','u1','Hi','Body',?,?)").run(T, T);
    db.prepare("INSERT INTO forum_posts (id, thread_id, author_id, body, created_at) VALUES ('p1','t1','u1','Reply',?)").run(T);
    db.prepare("INSERT INTO forum_reports (id, target_type, target_id, thread_id, reporter_id, reason, created_at) VALUES ('r1','thread','t1','t1','u1','spam',?)").run(T);
    db.prepare("INSERT INTO news (id, body, link, author_id, created_at, updated_at) VALUES ('n1','A','/forum','u1',?,?)").run(T, T);
    db.prepare("INSERT INTO news (id, body, link, author_id, created_at, updated_at) VALUES ('n2','B','/forum/t/1','u1',?,?)").run(T, T);
    db.prepare("INSERT INTO news (id, body, link, author_id, created_at, updated_at) VALUES ('n3','C','/puzzles','u1',?,?)").run(T, T);

    db.exec(migSql);

    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'forum%'").all()).toEqual([]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    const links = Object.fromEntries(db.prepare('SELECT id, link FROM news').all().map((r) => [r.id, r.link]));
    expect(links).toEqual({ n1: null, n2: null, n3: '/puzzles' });
    db.close();
  });
});
