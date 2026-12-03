'use strict';

/**
 * F524: while any other connection holds a read transaction on gomoku.db, a wal_checkpoint(TRUNCATE|RESTART) from any process
 * waits the 5 s busy timeout, stalls every app write (measured 4.9 s) and leaves the WAL in place. Server code uses
 * PASSIVE only; copies use VACUUM INTO / the backup API (server/db/backup.js).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'tests') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

test('no server code runs a TRUNCATE/RESTART WAL checkpoint', () => {
  const hits = walk(ROOT).filter((f) => /wal_checkpoint\s*\(\s*(TRUNCATE|RESTART)/i.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(ROOT, f));
  expect(hits).toEqual([]);
});
