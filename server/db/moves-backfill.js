'use strict';

/**
 * db/moves-backfill.js — fills game_moves from games.moves JSON (F521). Idempotent and batched: rows that already
 * have a BLOB are skipped, rows the codec cannot represent exactly stay JSON-only, and every BLOB is decoded and
 * compared with the source before it is written.
 */

const { encodeMoves, decodeMoves } = require('./moves-codec');

function backfillGameMoves(db, { batch = 500 } = {}) {
  const select = db.prepare(`
    SELECT g.id, g.moves FROM games g
    WHERE g.id > ? AND g.moves IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM game_moves m WHERE m.game_id = g.id)
    ORDER BY g.id LIMIT ?`);
  const insert = db.prepare('INSERT OR IGNORE INTO game_moves (game_id, data) VALUES (?, ?)');
  const stats = { written: 0, skipped: 0 };
  let after = '';
  for (;;) {
    const rows = select.all(after, batch);
    if (!rows.length) return stats;
    db.transaction(() => {
      for (const r of rows) {
        let parsed;
        try { parsed = JSON.parse(r.moves); } catch (_) { stats.skipped++; continue; }
        const bin = encodeMoves(parsed);
        if (!bin || JSON.stringify(decodeMoves(bin)) !== JSON.stringify(parsed)) { stats.skipped++; continue; }
        insert.run(r.id, bin);
        stats.written++;
      }
    })();
    after = rows[rows.length - 1].id;
  }
}

/**
 * F521 contract step — only when DB_DROP_MOVES_JSON=1 (an operator choice, taken in a LATER release than the expand step
 * and after a restore rehearsal: the old code reads games.moves, so rolling back past this point loses replays).
 * NULLs games.moves where a verified game_moves copy exists; move_count is kept. Rows without a BLOB are never touched.
 * The file only shrinks after a VACUUM (run it offline: `sqlite3 gomoku.db VACUUM`).
 */
function dropMovesJson(db, { batch = 500 } = {}) {
  const select = db.prepare(`
    SELECT g.id, g.moves, m.data FROM games g JOIN game_moves m ON m.game_id = g.id
    WHERE g.id > ? AND g.moves IS NOT NULL ORDER BY g.id LIMIT ?`);
  const upd = db.prepare('UPDATE games SET moves = NULL, move_count = COALESCE(move_count, ?) WHERE id = ? AND moves IS NOT NULL');
  const stats = { dropped: 0, kept: 0 };
  let after = '';
  for (;;) {
    const rows = select.all(after, batch);
    if (!rows.length) return stats;
    db.transaction(() => {
      for (const r of rows) {
        let ok = false; let count = null;
        try {
          const parsed = JSON.parse(r.moves);
          ok = JSON.stringify(decodeMoves(r.data)) === JSON.stringify(parsed);
          count = parsed.length;
        } catch (_) { ok = false; }
        if (!ok) { stats.kept++; continue; }
        upd.run(count, r.id);
        stats.dropped++;
      }
    })();
    after = rows[rows.length - 1].id;
  }
}

module.exports = { backfillGameMoves, dropMovesJson };
