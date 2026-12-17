'use strict';

/**
 * drain.js — F525 graceful drain on deploy (features/graceful-drain, owner decisions 2026-12-03).
 *
 * Shutdown (SIGTERM, flag GRACEFUL_DRAIN on): stop every room clock, write the ongoing games to a JSON file
 * synchronously, tell clients, then let index.js disconnect them. While draining, DisconnectHandler skips
 * grace/absence/outage bookkeeping — the drop is the restart, not the players.
 *
 * Boot: read + delete the file, put each room back (same gameId, every engine field, `_moveAcks` so a
 * retried move still replays its ack), restart its clock from the saved remaining time. Clients reconnect
 * on their own (`io server disconnect` → socket-client.js retries with auth.reconnect) and get room:joined.
 * After DRAIN_REJOIN_MS a seated player still without a socket enters the normal disconnect path.
 */

const logger = require('../utils/logger');
const roomManager = require('../managers/RoomManager');
const snapshotCodec = require('../managers/room-snapshot');
const { timerMap, disconnectTimers, drainState, broadcastLobbyUpdate } = require('./state');
const { startTimerForGame } = require('./handlers/GameHandler');
const DisconnectHandler = require('./handlers/DisconnectHandler');

const RESTART_MESSAGE = 'Máy chủ đang cập nhật — ván đấu sẽ tiếp tục sau vài giây.';

/**
 * Freeze and save. Runs once (several shutdown signals may arrive); returns the number of saved games,
 * or null on a repeated call.
 */
function drainForShutdown(io, { file, now = Date.now() }) {
  if (drainState.draining) return null;
  drainState.draining = true;
  for (const t of timerMap.values()) t.stop();
  const snap = snapshotCodec.buildSnapshot(roomManager.rooms.values(), timerMap, {
    now,
    onSkip: (roomId, err) => logger.error(`[Drain] room ${roomId} not saved: ${err.message}`),
  });
  try {
    snapshotCodec.writeSnapshotFile(file, snap);
  } catch (err) {
    logger.error('[Drain] snapshot write failed:', err.message);
    return 0;
  }
  // A grace / absence still running in the old process could end (and save, and rate) a game the next
  // boot restores. Those entries are rebuilt by the rejoin window, so they go now.
  for (const e of disconnectTimers.values()) { clearTimeout(e.timeout); clearInterval(e.countdown); }
  disconnectTimers.clear();
  // Only the saved games get the "your game continues" banner; everyone else sees the ordinary one.
  for (const e of snap.rooms) io.to(e.room.roomId).emit('server:restarting', { message: RESTART_MESSAGE, code: 'SERVER_RESTARTING' });
  logger.info(`[Drain] ${snap.rooms.length} ongoing game(s) saved to ${file}`);
  return snap.rooms.length;
}

/**
 * Restore at boot (before listen). Returns the restored rooms.
 * @param {{file: string, ttlMs: number, rejoinMs: number, now?: number}} opts
 */
function restoreOnBoot(io, { file, ttlMs, rejoinMs, now = Date.now() }) {
  const { snapshot, reason } = snapshotCodec.takeSnapshotFile(file, { now, ttlMs });
  if (!snapshot) {
    if (reason !== 'none') logger.warn(`[Drain] snapshot ignored (${reason})`);
    return [];
  }
  const restored = [];
  for (const entry of snapshot.rooms) {
    try {
      const { room, timer } = snapshotCodec.restoreEntry(entry);
      room.lastActivity = now;
      // A casual grace that was running at shutdown is gone with the old process; the clock resumes now
      // and a player who does not come back re-enters the disconnect path after the rejoin window.
      room.state = 'playing';
      for (const u of room.users.values()) u.presence = 'disconnected';
      if (!roomManager.adoptRoom(room)) {
        logger.warn(`[Drain] room ${room.roomId} not restored: id or a user already taken`);
        continue;
      }
      if (timer) {
        startTimerForGame(io, room, room.gameState,
          { blackPlayerId: timer.blackPlayerId, whitePlayerId: timer.whitePlayerId }, timer);
      }
      restored.push({ room, gameId: room.gameState.gameId });
    } catch (err) {
      logger.error('[Drain] room restore failed:', err.message);
    }
  }
  if (restored.length > 0) {
    broadcastLobbyUpdate(io);
    const t = setTimeout(() => checkRejoined(io, restored), rejoinMs);
    if (typeof t.unref === 'function') t.unref();
  }
  logger.info(`[Drain] restored ${restored.length}/${snapshot.rooms.length} game(s) saved ${now - snapshot.savedAt} ms ago`);
  return restored.map((r) => r.room);
}

/** End of the rejoin window: seated players still without a socket are treated as dropped now. */
function checkRejoined(io, restored) {
  for (const { room, gameId } of restored) {
    if (roomManager.getRoom(room.roomId) !== room || !room.gameState || room.gameState.gameId !== gameId) continue;
    for (const p of room.gameState.players) {
      const u = room.users.get(p.userId);
      DisconnectHandler.enterRestoredAbsence(io, room, { userId: p.userId, displayName: (u && u.displayName) || p.displayName });
    }
  }
}

module.exports = { drainForShutdown, restoreOnBoot, checkRejoined, RESTART_MESSAGE };
