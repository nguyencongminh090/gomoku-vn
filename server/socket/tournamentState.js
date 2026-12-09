'use strict';

/**
 * tournamentState.js — Tournament-scheduling-adjacent shared state: the
 * per-pairing TimerManager map and the deadline-sweep interval.
 *
 * Deliberately separate from server/socket/state.js's roomId-keyed
 * `timerMap` — this is the concrete form of "session model kept separate
 * from casual games" (features/tournament/user_story.md's architectural
 * constraint): same TimerManager *class*, disjoint *map*, disjoint
 * *cleanup lifecycle*.
 *
 * Design answer (b) (see the Phase 1-6 plan / docs/instruction/B48-*.md):
 * no per-pairing setTimeout — a single setInterval sweep over a Map of only
 * currently-pending deadlines, mirroring RoomManager._idleCleanup(). A
 * pairing is only ever in `pendingDeadlines` while it's short of
 * `InProgress`; it's removed the instant it advances past that (or resolves
 * to a terminal state), so the sweep's cost scales with matches currently
 * mid-scheduling, not tournament history.
 */

const config = require('../config');
const logger = require('../utils/logger');

/** @type {Map<string, TimerManager>} pairingId -> TimerManager instance */
const tournamentTimerMap = new Map();

/**
 * #566: seated players inside disconnect grace, keyed `${pairingId}:${userId}` (a user can sit in several
 * live matches). Value: { pairingId, userId, engine, since, until, timeout }.
 */
const tournamentGraceTimers = new Map();

/**
 * @type {Map<string, {engine: any, tournamentId: string,
 *   entryByUserId: Map<string,string>, userIdByEntry: Map<string,string>,
 *   startedAt?: number, _moveAcks?: any, [key: string]: any}>}
 * pairingId -> live match context, populated by TournamentMatchHandler.js
 * once a pairing reaches InProgress. Disjoint from RoomManager's rooms and
 * from state.js's timerMap/readyTimers — same "separate session model"
 * rule this whole file exists for.
 */
const tournamentGameMap = new Map();

/** @type {Map<string, {tournamentId: string, deadline: number}>} pairingId -> deadline bookkeeping */
const pendingDeadlines = new Map();

/** @type {Map<string, number>} tournamentId -> scheduled start epoch-ms */
const pendingStarts = new Map();

/**
 * Callback invoked once per overdue pairing found by the sweep. Installed by
 * TournamentManager at startup (one-directional dependency: this module
 * never requires TournamentManager, avoiding a circular require).
 * @type {null | (pairingId: string, tournamentId: string) => void}
 */
let onDeadline = null;

/**
 * Callback invoked once per draft tournament whose scheduled start time has arrived.
 * @type {null | (tournamentId: string) => void}
 */
let onScheduledStart = null;

/** @param {(pairingId: string, tournamentId: string) => void} fn */
function setDeadlineHandler(fn) {
  onDeadline = fn;
}

/** @param {(tournamentId: string) => void} fn */
function setScheduledStartHandler(fn) {
  onScheduledStart = fn;
}

/** Register a pairing's deadline for the sweep to watch. `deadline` is an epoch-ms number. */
function trackDeadline(pairingId, tournamentId, deadline) {
  pendingDeadlines.set(pairingId, { tournamentId, deadline });
}

/** Stop watching a pairing's deadline — call the instant it leaves a pre-InProgress state. */
function untrackDeadline(pairingId) {
  pendingDeadlines.delete(pairingId);
}

/** Register a draft tournament's scheduled start timestamp (epoch-ms) for auto-start. */
function trackScheduledStart(tournamentId, startsAtMs) {
  pendingStarts.set(tournamentId, startsAtMs);
}

/** Stop watching a tournament's scheduled start — call once started or cancelled. */
function untrackScheduledStart(tournamentId) {
  pendingStarts.delete(tournamentId);
}

function _sweep() {
  const now = Date.now();
  if (onDeadline) {
    for (const [pairingId, { tournamentId, deadline }] of pendingDeadlines) {
      if (now >= deadline) {
        onDeadline(pairingId, tournamentId);
      }
    }
  }
  if (onScheduledStart) {
    for (const [tournamentId, startsAtMs] of pendingStarts) {
      if (now >= startsAtMs) {
        onScheduledStart(tournamentId);
      }
    }
  }
}

// Late-bound through module.exports (not a direct `_sweep` reference) so
// that spying on the export (see tournamentDeadlineSweep.test.js, mirroring
// RoomManager's `this._idleCleanup()` pattern) actually intercepts what the
// interval calls.
const _sweepInterval = setInterval(() => module.exports._sweep(), config.TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS);
// #433: housekeeping must not keep the process alive (the HTTP server does); else every require() leaks a handle.
if (typeof _sweepInterval.unref === 'function') _sweepInterval.unref();

/** For clean process/test exit — mirrors RoomManager.shutdown(). */
function shutdown() {
  clearInterval(_sweepInterval);
  for (const timer of tournamentTimerMap.values()) timer.destroy();
  tournamentTimerMap.clear();
  pendingDeadlines.clear();
  pendingStarts.clear();
  tournamentGameMap.clear();
  for (const g of tournamentGraceTimers.values()) clearTimeout(g.timeout);
  tournamentGraceTimers.clear();
}

logger.info('[tournamentState] Initialized');

module.exports = {
  tournamentTimerMap,
  tournamentGraceTimers,
  tournamentGameMap,
  pendingDeadlines,
  pendingStarts,
  setDeadlineHandler,
  setScheduledStartHandler,
  trackDeadline,
  untrackDeadline,
  trackScheduledStart,
  untrackScheduledStart,
  _sweep,
  shutdown,
};
