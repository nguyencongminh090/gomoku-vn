'use strict';

/**
 * AccuracyService.js — Accuracy Check by request (#645, features/rapfi-engine/accuracy-requests.md).
 *
 * Members ask, only the owner's account runs the engine, and the server saves the readings it issued itself
 * (engine-access.js calls save()). Nothing a browser sends is stored as a result.
 */

const config = require('../config');
const database = require('../db/database');
const logger = require('../utils/logger');
const notifications = require('./NotificationService');

const MAX_PENDING = 3;
const QUEUE_LIMIT = 50;
/** Scoring version the client must match, `version` in client-v2/src/accuracy-score.ts. */
const VERSION = 'accuracy-v2';

class AccuracyError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AccuracyError';
    this.status = status;
    this.code = code;
  }
}

const db = () => database.db;
const now = () => new Date().toISOString();
const isOwner = (userId) => !!userId && config.ENGINE_OWNER_IDS.has(userId);
const enabled = () => config.ENGINE_LEASES_ENABLED && config.ENGINE_OWNER_IDS.size > 0;
const sourceOf = (source) => (source === 'tournament' ? 'tournament' : 'game');

/** The check for the replay as it is stored now, or undefined. Lazy require: engine-access saves through this module. */
function target(gameId, source) {
  const src = source === 'tournament' ? 'tournament' : undefined;
  const { replayId, code } = require('../v2/engine-access').accuracyTarget(gameId, src);
  if (!replayId) return { code };
  return { replayId, row: db().prepare('SELECT * FROM accuracy_checks WHERE game_id = ? AND source = ? AND replay_id = ?')
    .get(gameId, sourceOf(source), replayId) };
}

const asked = (checkId, userId) => !!db().prepare('SELECT 1 FROM accuracy_requests WHERE check_id = ? AND user_id = ?').get(checkId, userId);

/** A check is visible to its requesters and the owner. Others only learn that they can ask. */
function shape(userId, { replayId, row }) {
  const visible = !!row && (isOwner(userId) || asked(row.id, userId));
  return { canRequest: !!replayId && enabled(), status: visible ? row.status : null,
    result: visible && row.status === 'done' ? JSON.parse(row.result) : null };
}

function get(userId, gameId, source) {
  return shape(userId, target(gameId, source));
}

function request(userId, gameId, source) {
  if (!enabled()) throw new AccuracyError(503, 'ACCURACY_DISABLED', 'Kiểm tra độ chính xác đang tắt.');
  const found = target(gameId, source);
  if (!found.replayId) throw new AccuracyError(404, 'ACCURACY_UNAVAILABLE', 'Không kiểm tra được ván này.');
  db().transaction(() => {
    if (found.row && asked(found.row.id, userId)) return;
    if (!found.row || found.row.status === 'pending') {
      const n = db().prepare(`SELECT COUNT(*) AS n FROM accuracy_requests r JOIN accuracy_checks c ON c.id = r.check_id
        WHERE r.user_id = ? AND c.status = 'pending'`).get(userId).n;
      if (n >= MAX_PENDING) throw new AccuracyError(429, 'ACCURACY_LIMIT', `Bạn đang có ${MAX_PENDING} yêu cầu chờ.`);
    }
    const at = now();
    const id = found.row ? found.row.id : db().prepare(
      'INSERT INTO accuracy_checks (game_id, source, replay_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).run(gameId, sourceOf(source), found.replayId, at, at).lastInsertRowid;
    db().prepare('INSERT INTO accuracy_requests (check_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, at);
  })();
  return shape(userId, target(gameId, source));
}

function requireOwner(userId) {
  if (!isOwner(userId)) throw new AccuracyError(403, 'FORBIDDEN', 'Bạn không có quyền.');
}

const gameOf = (row) => (row.source === 'tournament' ? database.getTournamentGameById(row.game_id) : database.getGameById(row.game_id));

/** Pending checks, oldest first. `pagination.total` feeds the admin tab counter. */
function queue(userId) {
  requireOwner(userId);
  const rows = db().prepare("SELECT * FROM accuracy_checks WHERE status = 'pending' ORDER BY id LIMIT ?").all(QUEUE_LIMIT);
  const names = db().prepare(`SELECT u.display_name AS name FROM accuracy_requests r JOIN users u ON u.id = r.user_id
    WHERE r.check_id = ? ORDER BY r.created_at, u.id LIMIT 20`);
  const items = rows.map((row) => {
    const g = gameOf(row);
    const moves = g && (Array.isArray(g.moves) ? g.moves : JSON.parse(g.moves || '[]'));
    return { id: row.id, gameId: row.game_id, source: row.source, createdAt: row.created_at,
      black: g?.black_player_name ?? null, white: g?.white_player_name ?? null, moves: moves ? moves.length : 0,
      requesters: names.all(row.id).map((r) => r.name) };
  });
  const { total } = db().prepare("SELECT COUNT(*) AS total FROM accuracy_checks WHERE status = 'pending'").get();
  return { items, pagination: { page: 1, total, totalPages: 1 } };
}

function decline(userId, id) {
  requireOwner(userId);
  const { changes } = db().prepare("UPDATE accuracy_checks SET status = 'declined', updated_at = ? WHERE id = ? AND status = 'pending'")
    .run(now(), Number(id) || 0);
  if (!changes) throw new AccuracyError(404, 'ACCURACY_NOT_FOUND', 'Yêu cầu không còn chờ.');
  return { ok: true };
}

/** A finished run by the owner. Requesters hear about the first result only, not about re-runs. */
function save({ gameId, source, replayId, mode, preset, seconds, readings }) {
  const result = JSON.stringify({ version: VERSION, mode, preset, seconds, readings });
  const src = sourceOf(source);
  const { row, first } = db().transaction(() => {
    const old = db().prepare('SELECT status FROM accuracy_checks WHERE game_id = ? AND source = ? AND replay_id = ?').get(gameId, src, replayId);
    const at = now();
    db().prepare(`INSERT INTO accuracy_checks (game_id, source, replay_id, status, result, created_at, updated_at)
      VALUES (?, ?, ?, 'done', ?, ?, ?)
      ON CONFLICT (game_id, source, replay_id) DO UPDATE SET status = 'done', result = excluded.result, updated_at = excluded.updated_at`)
      .run(gameId, src, replayId, result, at, at);
    return { first: old?.status !== 'done',
      row: db().prepare('SELECT id, game_id, source FROM accuracy_checks WHERE game_id = ? AND source = ? AND replay_id = ?').get(gameId, src, replayId) };
  })();
  if (!first) return;
  const g = gameOf(row);
  const payload = { game: { id: gameId, source: src, black: g?.black_player_name ?? '', white: g?.white_player_name ?? '' } };
  for (const { user_id: userId } of db().prepare('SELECT user_id FROM accuracy_requests WHERE check_id = ?').all(row.id)) {
    // No actor: push() would replace the requester's earlier notice from the same actor.
    try { notifications.push(userId, 'accuracy_done', null, payload); } catch (err) { logger.warn('[Accuracy] notify failed', { err: err.message }); }
  }
}

module.exports = { AccuracyError, MAX_PENDING, VERSION, isOwner, get, request, queue, decline, save };
