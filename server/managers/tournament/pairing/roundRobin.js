'use strict';

/**
 * roundRobin.js — Circle method scheduling.
 *
 * Unlike Swiss/Double Elimination, round robin's entire schedule is fully
 * determined at tournament start (it never depends on results), so it's
 * generated once up front rather than round-by-round.
 *
 * Pure function — no I/O. Input: an array of player ids in seed/registration
 * order. Output: every round's pairings, in order.
 */

/**
 * Generate every round of a round-robin schedule via the circle method: fix
 * player 0, rotate the rest around a circle each round, pairing opposite
 * positions. An odd field gets a synthetic bye seat rotated in with everyone
 * else, so each player sits out exactly one round.
 *
 * @param {string[]} players
 * @returns {{player1: string, player2: string|null}[][]} one array of
 *   pairings per round; player2:null = that round's bye.
 */
function generateAllRounds(players) {
  if (players.length <= 1) return [];

  const list = players.length % 2 === 0 ? [...players] : [...players, null];
  const n = list.length;
  const rounds = n - 1;
  const half = n / 2;
  const arr = [...list];
  const allRounds = [];

  for (let r = 0; r < rounds; r++) {
    const pairings = [];
    for (let i = 0; i < half; i++) {
      const p1 = arr[i];
      const p2 = arr[n - 1 - i];
      if (p1 !== null && p2 !== null) {
        pairings.push({ player1: p1, player2: p2 });
      } else {
        pairings.push({ player1: p1 !== null ? p1 : p2, player2: null });
      }
    }
    allRounds.push(pairings);

    // Rotate: player 0 stays fixed, the rest shift one position clockwise.
    const fixed = arr[0];
    const rest = arr.slice(1);
    rest.unshift(rest.pop());
    arr.splice(0, arr.length, fixed, ...rest);
  }

  return allRounds;
}

/**
 * Open schedule (#550): every unordered pair once, no byes. Order follows the
 * circle method so the list reads in a balanced order; nothing depends on it.
 *
 * @param {string[]} players
 * @returns {{player1: string, player2: string}[]}
 */
function generateAllPairs(players) {
  return generateAllRounds(players).flat().filter((p) => p.player2 !== null);
}

/**
 * Estimated moves per player in one game, for the open-schedule clash window
 * (#550, locked 2026-12-05). 60 moves each = 120 moves a game.
 */
const EST_MOVES_PER_PLAYER = 60;

/**
 * Estimated wall-clock length (ms) of one pairing, used to refuse agreed
 * times that overlap (#550). Per game:
 *   - per_game / blitz: 2 x main time + increment x 120 moves.
 *   - per_move: the clock is a per-move cap with no main time; assume each
 *     of the 120 moves uses half its cap (60 s/move -> 60 min).
 * Series: fixedCount x gameCount; raceToMargin estimated as target + margin games.
 *
 * @param {object} ruleSet — validated tournament ruleSet
 * @returns {number}
 */
function estimateMatchMs(ruleSet) {
  const moves = 2 * EST_MOVES_PER_PLAYER;
  const t = ruleSet.timerSeconds || 0;
  const inc = ruleSet.timerIncrementSeconds || 0;
  const perGameSec = ruleSet.timerMode === 'per_move'
    ? (moves * t) / 2
    : 2 * t + (ruleSet.timerMode === 'blitz' ? inc * moves : 0);
  let games = 1;
  if (ruleSet.seriesMode === 'fixedCount') games = ruleSet.seriesGameCount || 1;
  else if (ruleSet.seriesMode === 'raceToMargin') games = (ruleSet.seriesTargetScore || 1) + (ruleSet.seriesMargin || 0);
  return Math.round(perGameSec * games * 1000);
}

module.exports = { generateAllRounds, generateAllPairs, estimateMatchMs, EST_MOVES_PER_PLAYER };
