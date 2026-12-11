'use strict';

/** clock-presets.js — the clocks a challenge or a club game can name (#198, #254). */

/** Time keys → the existing Fischer clock (`blitz`: total + increment per move). */
const PRESETS = {
  '1+0': { timerMode: 'blitz', timerSeconds: 60, timerIncrementSeconds: 0 },
  '3+2': { timerMode: 'blitz', timerSeconds: 180, timerIncrementSeconds: 2 },
  '5+3': { timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 },
  '10+0': { timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 0 },
  '1+1': { timerMode: 'blitz', timerSeconds: 60, timerIncrementSeconds: 1 },
  '7+3': { timerMode: 'blitz', timerSeconds: 420, timerIncrementSeconds: 3 },
  // "m<s>" = per-move clock: each player gets <s> seconds per move (TimerManager 'per_move').
  m60: { timerMode: 'per_move', timerSeconds: 60 },
  m45: { timerMode: 'per_move', timerSeconds: 45 },
  m30: { timerMode: 'per_move', timerSeconds: 30 },
  m5: { timerMode: 'per_move', timerSeconds: 5 },
};

module.exports = { PRESETS };
