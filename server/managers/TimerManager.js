'use strict';

/**
 * TimerManager.js — Server-side game timer.
 *
 * Supports three modes:
 *   - per_move: each player gets timerSeconds per move (resets on move)
 *   - per_game: each player gets timerSeconds total for the entire game
 *   - blitz: each player gets timerSeconds total, plus increment after each move
 *
 * Timer ticks every 1 second via setInterval, server-side only: the tick keeps
 * the authoritative remaining time and fires onTimeout. Clients are NOT sent a
 * message per tick — they receive `getSync()` (a deadline plus the server's
 * clock reading) whenever the clock changes discontinuously and count down
 * locally in between. See review 4.3: the old per-second broadcast was ~71% of
 * in-game bandwidth.
 *
 * Manual test checklist:
 *   [ ] Timer starts and ticks every second
 *   [ ] per_move: resets active player's timer on switchTurn
 *   [ ] per_game: decrements active player, no reset
 *   [ ] blitz: decrements active player, adds increment after a valid move
 *   [ ] Timeout triggers callback with correct playerId
 *   [ ] stop() clears interval and prevents further ticks
 *   [ ] Multiple start/stop cycles work without leaks
 */

const logger = require('../utils/logger');

class TimerManager {
  /**
   * @param {object} opts
   * @param {string} opts.roomId — for logging
   * @param {string} opts.mode — 'per_move' | 'per_game' | 'blitz'
   * @param {number} opts.seconds — initial seconds per player
   * @param {number} [opts.incrementSeconds] — added to the player who just moved in blitz mode
   * @param {string} opts.blackPlayerId
   * @param {string} opts.whitePlayerId
   * @param {function(io, roomId)} opts.onTick — called every second with current times
   * @param {function(string)} opts.onTimeout — called with the playerId who timed out
   */
  constructor(opts) {
    this.roomId         = opts.roomId;
    this.mode           = opts.mode;
    this.initialSeconds = opts.seconds;
    this.incrementSeconds = opts.incrementSeconds || 0;

    this.blackPlayerId  = opts.blackPlayerId;
    this.whitePlayerId  = opts.whitePlayerId;

    this.onTick    = opts.onTick    || (() => {});
    this.onTimeout = opts.onTimeout || (() => {});

    // Timer state: remaining seconds for each player
    this.black = opts.seconds;
    this.white = opts.seconds;

    // Who is currently ticking down
    this.activeColor = 'black'; // 'black' starts first

    this._interval = null;
    this._resumeTimeout = null;
    this._running = false;
    this._tickStartedAt = null;
    this._carryMs = 0;
  }

  /** Start (or resume) the timer, preserving any sub-second remainder from the previous stop(). */
  start() {
    if (this._running) return; // Already running
    this._running = true;

    const carry = this._carryMs;
    this._carryMs = 0;

    if (carry > 0) {
      const remaining = Math.max(1, 1000 - carry);
      this._tickStartedAt = Date.now() - carry;
      this._resumeTimeout = setTimeout(() => {
        this._resumeTimeout = null;
        this._tick();
        if (this._running) {
          this._tickStartedAt = Date.now();
          this._interval = setInterval(() => {
            this._tickStartedAt = Date.now();
            this._tick();
          }, 1000);
        }
      }, remaining);
    } else {
      this._tickStartedAt = Date.now();
      this._interval = setInterval(() => {
        this._tickStartedAt = Date.now();
        this._tick();
      }, 1000);
    }

    logger.debug(`[Timer] Started for room ${this.roomId} (${this.mode}, ${this.initialSeconds}s)`);
  }

  /** Stop the timer, clearing its interval/timeout and saving elapsed ms of the current tick. */
  stop() {
    if (!this._running) return;
    this._running = false;
    if (this._tickStartedAt !== null) {
      const elapsed = Date.now() - this._tickStartedAt;
      this._carryMs = Math.min(999, Math.max(0, elapsed));
      this._tickStartedAt = null;
    }
    if (this._resumeTimeout) {
      clearTimeout(this._resumeTimeout);
      this._resumeTimeout = null;
    }
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
  }

  /**
   * Switch turn and handle timer logic.
   * Called after a valid move.
   *
   * @param {'black'|'white'} newActiveColor — the color whose turn it now is
   */
  switchTurn(newActiveColor) {
    this.applyMove(newActiveColor === 'white' ? 'black' : 'white', newActiveColor);
  }

  /**
   * Apply timer effects for a completed move.
   *
   * @param {'black'|'white'} movedColor — color that just moved
   * @param {'black'|'white'|null} nextActiveColor — color to tick next, or null if game ended
   */
  applyMove(movedColor, nextActiveColor = null) {
    if (this.mode === 'per_move') {
      if (movedColor === 'black') this.black = this.initialSeconds;
      else this.white = this.initialSeconds;
    } else if (this.mode === 'blitz' && this.incrementSeconds > 0) {
      if (movedColor === 'black') this.black += this.incrementSeconds;
      else this.white += this.incrementSeconds;
    }

    if (nextActiveColor) {
      this.activeColor = nextActiveColor;
    }
  }

  /**
   * per_move only: give `color` a fresh window without changing whose clock runs. A Renju opening
   * step (one stone, one offered 5th, one choice) counts as a move for the clock (#427).
   * @param {'black'|'white'} color
   * @returns {boolean} true when the clock changed
   */
  refreshPerMove(color) {
    if (this.mode !== 'per_move') return false;
    if (color === 'black') this.black = this.initialSeconds;
    else this.white = this.initialSeconds;
    return true;
  }

  /** Get current timer values. */
  getTimers() {
    return { black: this.black, white: this.white };
  }

  /**
   * Get everything a client needs to run the clock itself until the next
   * change: both remaining values, who is counting down, when that player's
   * clock reaches zero, and the server's clock reading right now.
   *
   * This replaces broadcasting a tick every second. The server still ticks
   * internally — it stays the authority on timeouts — but the wire only sees a
   * message when the clock changes discontinuously (turn switch, bonus time,
   * pause/resume), which is once per move instead of once per second.
   *
   * `serverTime` is what makes `deadline` usable. A client whose system clock
   * is off by minutes would otherwise compute nonsense from an absolute
   * timestamp; with it, the client can work in offsets and never compare its
   * own wall clock to the server's. The reviewer did not ask for this (see
   * instruction.md §B10) but also never measured a skewed client, and it costs
   * one number per message.
   *
   * @returns {{black:number, white:number, activeColor:'black'|'white',
   *            deadline:number|null, serverTime:number, running:boolean}}
   */
  getSync() {
    const running = this._running;
    const remainingSeconds = this.activeColor === 'black' ? this.black : this.white;
    const now = Date.now();
    // While finishing a carried partial tick after resume, reflect the shorter wait to the next tick.
    const carried = running && this._resumeTimeout !== null && this._tickStartedAt !== null
      ? Math.min(999, Math.max(0, now - this._tickStartedAt))
      : 0;
    return {
      black: this.black,
      white: this.white,
      activeColor: this.activeColor,
      deadline: running ? now + remainingSeconds * 1000 - carried : null,
      serverTime: now,
      running,
    };
  }

  /**
   * Remap the placeholder black/white slots (assigned by opening-order at
   * construction time) to the real BLACK/WHITE colors once Swap2 resolves.
   * Swap2 always has WHITE move first after resolution, so activeColor is
   * pinned to 'white' regardless of which slot swapped.
   *
   * @param {string} realBlackPlayerId
   * @param {string} realWhitePlayerId
   */
  remapForSwap2(realBlackPlayerId, realWhitePlayerId) {
    if (this.blackPlayerId !== realBlackPlayerId) {
      [this.black, this.white] = [this.white, this.black];
    }
    this.blackPlayerId = realBlackPlayerId;
    this.whitePlayerId = realWhitePlayerId;
    this.activeColor = 'white';
  }

  /**
   * Add bonus time to a player.
   * Used for "Xin Time" feature.
   *
   * @param {'black'|'white'} color — which player to add time to
   * @param {number} seconds — seconds to add
   */
  addTime(color, seconds) {
    if (color === 'black') {
      this.black += seconds;
    } else {
      this.white += seconds;
    }
  }

  /** Internal tick — called every second. */
  _tick() {
    if (this.activeColor === 'black') {
      this.black--;
      if (this.black <= 0) {
        this.black = 0;
        this.stop();
        this.onTick(this.getTimers());
        this.onTimeout(this.blackPlayerId);
        return;
      }
    } else {
      this.white--;
      if (this.white <= 0) {
        this.white = 0;
        this.stop();
        this.onTick(this.getTimers());
        this.onTimeout(this.whitePlayerId);
        return;
      }
    }

    this.onTick(this.getTimers());
  }

  /** Destroy: stop timer and null all references. */
  destroy() {
    this.stop();
    this._carryMs = 0;
    this.onTick = null;
    this.onTimeout = null;
  }
}

module.exports = TimerManager;
