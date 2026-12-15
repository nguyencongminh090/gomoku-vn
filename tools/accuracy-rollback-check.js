'use strict';
// Run from the project root. Never open an existing DB or modify the checkout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const { randomBytes, createHash } = require('node:crypto');
const SQLite = require('better-sqlite3');

const base = '861ceb910b38ef19f9b56dfc1ea46dcb5b52ce40';
const root = path.resolve(__dirname, '..');
const overlay = [
  'db/migrations/035_opening_record.sql', 'db/games.js', 'db/tournaments.js',
  'managers/opening-record.js', 'socket/handlers/GameHandler.js',
  'socket/handlers/TournamentMatchHandler.js', 'routes/games.js', 'routes/tournamentGames.js',
];

async function check(phase) {
  const dbApi = require(path.resolve('server/db/database'));
  const { db } = dbApi;
  const v34 = phase === 'seed' || phase === 'restore';
  assert.equal(db.pragma('user_version', { simple: true }), v34 ? 34 : 35);
  const now = '2026-12-14T00:00:00.000Z';
  const players = ['BLACK', 'WHITE'].map((color, i) => ({
    id: 'guest' + i, entryId: 'entry' + i, name: 'Guest' + i, color, isGuest: true,
  }));
  const match = {
    players, boardSize: 15, roomId: 'room', tournamentId: 't', pairingId: 'p',
    moveHistory: [{ x: 7, y: 7, color: 'BLACK' }], walls: [], portals: [],
    startedAt: now, endedAt: now, winningRule: 'standard', result: { winner: 'draw', reason: 'draw' },
  };
  if (phase === 'seed') {
    dbApi.createTournament({ id: 't', name: 'Test', format: 'swiss', organizerName: 'Owner', ruleSet: {}, createdAt: now });
    for (const p of players) dbApi.saveTournamentPlayer({
      entryId: p.entryId, tournamentId: 't', guestId: p.id, displayName: p.name, registeredAt: now,
    });
    dbApi.createTournamentRound({ id: 'r', tournamentId: 't', roundIndex: 1 });
    dbApi.savePairing({ pairingId: 'p', roundId: 'r', tournamentId: 't', state: 'Completed',
      player1EntryId: 'entry0', player2EntryId: 'entry1', deadline: now, pairedAt: now });
    dbApi.saveGame({ ...match, gameId: 'old' });
    dbApi.saveTournamentGame({ ...match, gameId: 'old-t', gameIndex: 1 });
  }
  const room = id => dbApi.getGameById(id);
  const tournament = id => dbApi.getTournamentGameById(id);
  assert.deepEqual(JSON.parse(room('old').moves), match.moveHistory);
  assert.deepEqual(tournament('old-t').moves, match.moveHistory);
  if (v34) {
    assert.equal(room('new'), undefined);
  } else {
    assert.equal(room('old').opening_record, null);
    assert.equal(tournament('old-t').opening_record, null);
    if (phase === 'upgrade') dbApi.saveGame({ ...match, gameId: 'new', openingRecord: 'ordinary' });
    if (phase === 'fallback') {
      assert.equal(room('new').opening_record, 'ordinary');
      dbApi.saveGame({ ...match, gameId: 'new', openingRecord: 'swap2_pending',
        moveHistory: [{ ...match.moveHistory[0], x: 8 }] });
      dbApi.saveTournamentGame({ ...match, gameId: 'new-t', gameIndex: 2, openingRecord: 'ordinary' });
    }
    if (phase !== 'upgrade') {
      assert.equal(room('new').opening_record, 'swap2_pending');
      assert.equal(tournament('new-t').opening_record, 'ordinary');
      assert.deepEqual(JSON.parse(room('new').moves), [{ ...match.moveHistory[0], x: 8 }]);
      assert.deepEqual(tournament('new-t').moves, match.moveHistory);
    }
  }
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  if (phase === 'seed') await db.backup(process.env.GOMOKU_DB_PATH + '.backup');
  if (phase === 'upgrade') await db.backup(process.env.GOMOKU_DB_PATH + '.v35');
  if (phase === 'fallback') {
    const { server } = require(path.resolve('server/index.js'));
    if (!server.listening) await require('node:events').once(server, 'listening');
    assert.equal(require(path.resolve('server/config')).ENGINE_LEASES_ENABLED, false);
    for (const url of ['/api/games/new', '/api/tournament-games/new-t']) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + url);
      assert.equal(response.status, 200);
      const { game } = await response.json();
      assert.equal(game.moves.length, 1);
      for (const key of ['opening_record', 'black_entry_id', 'white_entry_id']) assert.ok(!(key in game));
    }
    server.close();
  }
  db.close();
}

function run() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'accuracy-rollback-'));
  const db = path.join(tmp, 'test.db');
  const fallback = path.join(tmp, 'fallback');
  const old = path.join(tmp, 'old');
  function invoke(cwd, phase, file = db) {
    execFileSync(process.execPath, [__filename, phase], { cwd, timeout: 30000,
      env: { PATH: process.env.PATH, NODE_ENV: 'test', JWT_SECRET: randomBytes(32).toString('hex'),
        GOMOKU_DB_PATH: file, LOG_LEVEL: 'error', PORT: '0', LISTEN_HOST: '127.0.0.1',
        METRICS_PORT: '0', ENGINE_LEASES_ENABLED: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] });
    console.log(phase + ' OK');
  }
  try {
    fs.mkdirSync(old);
    const archive = path.join(tmp, 'base.tar');
    execFileSync('git', ['archive', '-o', archive, base, 'server', 'client-v2/src/shared', 'package.json'], { cwd: root });
    execFileSync('tar', ['-xf', archive, '-C', old]);
    fs.cpSync(old, fallback, { recursive: true });
    const patch = Buffer.concat(overlay.map(file => {
      const original = 'server/' + file;
      const modified = 'next/' + original;
      fs.mkdirSync(path.dirname(path.join(tmp, modified)), { recursive: true });
      fs.copyFileSync(path.join(root, original), path.join(tmp, modified));
      const src = fs.existsSync(path.join(old, original)) ? 'old/' + original : '/dev/null';
      const diff = spawnSync('diff', ['-u', '--label', src, '--label', modified, src, modified], { cwd: tmp });
      assert.equal(diff.status, 1, 'Expected a compatibility change in ' + file);
      return diff.stdout;
    }));
    execFileSync('git', ['apply', '--whitespace=error', '-'], { cwd: fallback, input: patch });
    for (const file of overlay) assert.deepEqual(fs.readFileSync(path.join(fallback, 'server', file)),
      fs.readFileSync(path.join(root, 'server', file)));
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
    invoke(old, 'seed');
    // Force the second ALTER to fail on an independent copy. The first must roll back too.
    const collision = db + '.collision';
    fs.copyFileSync(db + '.backup', collision);
    const broken = new SQLite(collision);
    broken.exec('ALTER TABLE tournament_games ADD COLUMN opening_record TEXT');
    broken.close();
    assert.throws(() => invoke(root, 'upgrade', collision), /duplicate column name: opening_record/);
    const unchanged = new SQLite(collision, { readonly: true });
    assert.equal(unchanged.pragma('user_version', { simple: true }), 34);
    assert.ok(!unchanged.pragma('table_info(games)').some(c => c.name === 'opening_record'));
    unchanged.close();
    console.log('failed migration stays at v34 OK');
    invoke(root, 'upgrade');
    assert.throws(() => invoke(old, 'reject', db + '.v35'), /user_version 35 is newer than this app \(34\)/);
    console.log('v34 refuses v35 OK');
    invoke(fallback, 'fallback', db + '.v35');
    invoke(root, 'forward', db + '.v35');
    invoke(old, 'restore', db + '.backup');
    if (process.argv[2] === '--save') {
      const dir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'gomoku-vn');
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const hash = createHash('sha256').update(patch).digest('hex');
      const file = path.join(dir, 'rollback-' + base.slice(0, 8) + '-' + hash.slice(0, 12) + '.patch');
      if (!fs.existsSync(file)) fs.writeFileSync(file, patch, { flag: 'wx', mode: 0o600 });
      assert.deepEqual(fs.readFileSync(file), patch);
      console.log(hash, file);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv.length === 2 || process.argv[2] === '--save') run();
else if (process.env.GOMOKU_DB_PATH?.startsWith(path.join(os.tmpdir(), 'accuracy-rollback-'))
         && process.env.NODE_ENV === 'test') {
  check(process.argv[2]).then(() => process.exit(0), e => { console.error(e); process.exit(1); });
} else throw new Error('Run without arguments');
