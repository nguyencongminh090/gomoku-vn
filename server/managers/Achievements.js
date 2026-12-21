'use strict';

/**
 * Achievements — badges + win streak, derived on read from RATED games only (#199, decided
 * 2026-10-09). Pure functions; nothing is stored. `results` is newest-first 'win'|'loss'|'draw'.
 * A loss or a draw ends a streak.
 */

const STREAK_WINDOW = 1000; // newest rated games considered for the streak

/** Badge ids → how they're earned. Order = display order. */
const BADGES = [
  ...[1, 10, 50, 100, 500, 1000].map((wins) => ({
    id: wins === 1 ? 'first_win' : `wins_${wins}`,
    requiresHistory: true,
    test: (s) => s.rankedWins >= wins,
  })),
  ...[500, 100, 10, 1].map((rank) => ({
    id: `top_${rank}`,
    test: (s) => s.bestRank != null && s.bestRank <= rank,
  })),
];

/** @param {string[]} results newest first @returns {{current:number, best:number}} */
function streaks(results) {
  let current = 0;
  while (current < results.length && results[current] === 'win') current++;
  let best = 0;
  let run = 0;
  for (const r of results) {
    run = r === 'win' ? run + 1 : 0;
    if (run > best) best = run;
  }
  return { current, best };
}

/**
 * @param {{rankedWins:number, bestRank:number|null}} stats bestRank = best (lowest) rank over all categories, null if unranked
 * @param {{showHistory:boolean}} opts
 * @returns {string[]} earned badge ids
 */
function badges(stats, { showHistory }) {
  return BADGES.filter((b) => (showHistory || !b.requiresHistory) && b.test(stats)).map((b) => b.id);
}

module.exports = { STREAK_WINDOW, BADGES, streaks, badges };
