'use strict';

/**
 * disconnect-grace-core.js — the one per-game disconnect grace budget (#494), shared by the casual room
 * (DisconnectHandler.startDisconnectGrace) and the tournament match (TournamentMatchHandler, #566).
 *
 * The budget lives on the engine (`engine.absence.left[userId]`, ms): cumulative per player per game,
 * opened at config.DISCONNECT_GRACE_MS on the first drop, and returning does not refill it.
 */

const config = require('../config');

/** The game's absence bookkeeping (budget left per player, who was absent when it ended — #495 reads it). */
function absenceOf(engine) {
  if (!engine.absence) engine.absence = { left: {}, absentAtEnd: [] };
  return engine.absence;
}

/** Open (first drop) or read a player's grace budget; returns the ms left (>= 0). */
function graceBudgetMs(engine, userId) {
  const ab = absenceOf(engine);
  if (typeof ab.left[userId] !== 'number') ab.left[userId] = config.DISCONNECT_GRACE_MS;
  return Math.max(0, ab.left[userId]);
}

/** Charge the time one drop used (since -> now) against the player's budget. */
function spendGraceBudget(engine, userId, since, now = Date.now()) {
  if (typeof since !== 'number') return;
  const ab = absenceOf(engine);
  if (typeof ab.left[userId] === 'number') ab.left[userId] = Math.max(0, ab.left[userId] - (now - since));
}

module.exports = { absenceOf, graceBudgetMs, spendGraceBudget };
