#!/usr/bin/env node
'use strict';

/**
 * scripts/verify-backup.js — restore rehearsal for a gomoku-*.db.gz backup (F523).
 *
 *   node scripts/verify-backup.js [file.db.gz | dir]   default dir: $GOMOKU_BACKUP_DIR or /run/media/ngmint/Data/Backup/gomoku-vps-backups (newest gomoku-*.db.gz)
 *
 * Restores the backup into a fresh temp dir (never the live DB), then: PRAGMA integrity_check, foreign_key_check,
 * row counts (users, games, game_moves) compared with the last verified run, and decodes every game_moves BLOB.
 * Prints counts and timings only — never DB contents. The temp copy is shredded afterwards.
 * Exit 0 = OK; 1 = verification failed; 2 = usage/IO error. One summary line is appended to <dir>/verify.log.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');
const { decodeMoves } = require('../server/db/moves-codec');

const TABLES = ['users', 'games', 'game_moves'];
const MAX_DROP = 0.05; // a row count falling >5% below the last verified backup is treated as data loss

function newestBackup(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^gomoku-.*\.db\.gz$/.test(f)).sort();
  if (!files.length) throw new Error(`no gomoku-*.db.gz in ${dir}`);
  return path.join(dir, files[files.length - 1]); // names carry a UTC timestamp, so lexical = chronological
}

function shredDir(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    try { execFileSync('shred', ['-u', p], { stdio: 'ignore' }); } catch { fs.rmSync(p, { force: true }); }
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

async function verify(file, { stateFile } = {}) {
  const t0 = Date.now();
  const errors = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-verify-'));
  fs.chmodSync(tmp, 0o700);
  const dbPath = path.join(tmp, 'restore.db');
  const result = { file: path.basename(file), ok: false, errors, counts: {}, ms: {} };
  try {
    await pipeline(fs.createReadStream(file), zlib.createGunzip(), fs.createWriteStream(dbPath, { mode: 0o600 }));
    result.ms.restore = Date.now() - t0;
    result.bytes = fs.statSync(dbPath).size;

    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      let t = Date.now();
      const integ = db.pragma('integrity_check', { simple: false }).map((r) => r.integrity_check);
      if (integ.length !== 1 || integ[0] !== 'ok') errors.push(`integrity_check: ${integ.length} problem(s)`);
      result.ms.integrity = Date.now() - t;

      t = Date.now();
      const fk = db.pragma('foreign_key_check');
      if (fk.length) errors.push(`foreign_key_check: ${fk.length} violation(s)`);
      result.ms.fk = Date.now() - t;

      for (const tbl of TABLES) result.counts[tbl] = db.prepare(`SELECT COUNT(*) AS n FROM ${tbl}`).get().n;
      if (!result.counts.users) errors.push('users table is empty');

      t = Date.now();
      let bad = 0; let moves = 0;
      for (const row of db.prepare('SELECT data FROM game_moves').iterate()) {
        try { moves += decodeMoves(row.data).length; } catch { bad++; }
      }
      if (bad) errors.push(`game_moves: ${bad} BLOB(s) failed to decode`);
      result.counts.moves = moves;
      result.ms.decode = Date.now() - t;
    } finally {
      db.close();
    }

    if (stateFile && fs.existsSync(stateFile)) {
      const prev = JSON.parse(fs.readFileSync(stateFile, 'utf8')).counts || {};
      for (const tbl of TABLES) {
        if (prev[tbl] && result.counts[tbl] < prev[tbl] * (1 - MAX_DROP)) {
          errors.push(`${tbl}: ${result.counts[tbl]} rows, was ${prev[tbl]} in the last verified backup`);
        }
      }
    }
  } catch (err) {
    errors.push(`restore/open failed: ${err.message}`);
  } finally {
    shredDir(tmp);
  }
  result.ms.total = Date.now() - t0;
  result.ok = errors.length === 0;
  if (result.ok && stateFile) fs.writeFileSync(stateFile, JSON.stringify({ file: result.file, counts: result.counts }));
  return result;
}

function summary(r) {
  const c = Object.entries(r.counts).map(([k, v]) => `${k}=${v}`).join(' ');
  const ms = Object.entries(r.ms).map(([k, v]) => `${k}=${v}ms`).join(' ');
  return `${new Date().toISOString()} ${r.ok ? 'OK' : 'FAIL'} ${r.file} ${c} ${ms}${r.ok ? '' : ` :: ${r.errors.join('; ')}`}`;
}

async function main() {
  const arg = process.argv[2] || process.env.GOMOKU_BACKUP_DIR || '/run/media/ngmint/Data/Backup/gomoku-vps-backups';
  let file; let dir;
  try {
    if (fs.statSync(arg).isDirectory()) { dir = arg; file = newestBackup(arg); } else { file = arg; dir = path.dirname(arg); }
  } catch (err) {
    console.error(`verify-backup: ${err.message}`);
    process.exit(2);
  }
  const r = await verify(file, { stateFile: path.join(dir, 'verify-state.json') });
  const line = summary(r);
  try { fs.appendFileSync(path.join(dir, 'verify.log'), line + '\n'); } catch { /* read-only dir: stdout still has it */ }
  (r.ok ? console.log : console.error)(line);
  process.exit(r.ok ? 0 : 1);
}

if (require.main === module) main();

module.exports = { verify, newestBackup, summary };
