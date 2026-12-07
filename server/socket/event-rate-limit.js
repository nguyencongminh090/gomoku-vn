'use strict';

/**
 * event-rate-limit.js — per-socket token buckets for C→S events (#528).
 *
 * Layered under the global flood cap (SocketHandler io.use: 50 events/s, disconnect on a streak):
 * that cap stops raw floods, this one stops a client spamming ONE kind of action well below 50/s
 * (draw offers at the opponent, room create/join churn, ...). Over budget → the event is dropped and
 * the client gets an ack error (or one `room:error` per bucket per second when it sent no ack). Never
 * a disconnect: that stays the flood middleware's job.
 *
 * Budgets are by bucket, not by event name, so alternating `game:move` / `game:move2` / `tmatch:move` /
 * `tmatch:move2` cannot double a budget. State lives in the connection closure (one limiter per socket), so nothing
 * needs cleanup on disconnect. Kept out of config.js on purpose: tests mock ../config with a few keys.
 *
 * Exempt: socket.io lifecycle events, `net:ping` (liveness), `engine:*` (EngineHandler has its own
 * limiter, `engine:line` is legitimately ~30/s) and events that already carry a per-handler limit with
 * its own error code (chat, reactions, DMs, lobby search) — a second, different refusal there would
 * only confuse the client.
 */

// capacity = burst allowed at once; perSec = sustained refill.
const BUCKETS = Object.freeze({
  // Turn-based play: a human places ≤ ~2 stones/s across both colours; the client retries a move
  // only after a 5 s ack timeout (game-ui.js MOVE_ACK_TIMEOUT_MS). Wide headroom, still cuts a burst.
  move: { capacity: 10, perSec: 4 },
  // Requests aimed at the opponent: a burst of 5, then one per 5 s.
  offer: { capacity: 5, perSec: 0.2 },
  // Creating rooms/tournaments.
  create: { capacity: 5, perSec: 0.2 },
  // Leaving a board page (F572): each one tells the opponent, so no flapping; a person navigates far slower.
  detach: { capacity: 10, perSec: 0.5 },
  // Everything else (room/seat actions, answers, subscriptions, tournament actions).
  default: { capacity: 20, perSec: 5 },
});

const EVENT_BUCKET = Object.freeze({
  'game:move': 'move', 'game:move2': 'move', 'tmatch:move': 'move', 'tmatch:move2': 'move',
  'game:swap2_place': 'move', 'game:swap2_choice': 'move',
  'tmatch:swap2_place': 'move', 'tmatch:swap2_choice': 'move',
  'game:draw_offer': 'offer', 'game:undo_request': 'offer', 'game:request_time': 'offer',
  'tmatch:draw_offer': 'offer',
  'room:detach': 'detach', 'tmatch:unsubscribe': 'detach',
  'room:create': 'create', 'tournament:create': 'create',
});

const EXEMPT = new Set([
  'disconnect', 'disconnecting', 'error', 'net:ping',
  'chat:message', 'tmatch:chat_message', 'room:react', 'private_message:send',
  'lobby:online_query', 'lobby:rooms_query',
]);

/** Bucket name for an event, or null when the event is not limited here. */
function bucketOf(event) {
  if (EXEMPT.has(event) || event.startsWith('engine:')) return null;
  return EVENT_BUCKET[event] || 'default';
}

/**
 * One limiter per socket. take(event) → null when allowed (or exempt), else the bucket name.
 * @param {{now?: () => number, buckets?: object}} [opts]
 */
function createEventLimiter({ now = Date.now, buckets = BUCKETS } = {}) {
  const state = new Map(); // bucket → { tokens, at }
  return {
    take(event) {
      const name = bucketOf(event);
      if (!name) return null;
      const { capacity, perSec } = buckets[name];
      const t = now();
      let b = state.get(name);
      if (!b) { b = { tokens: capacity, at: t }; state.set(name, b); }
      b.tokens = Math.min(capacity, b.tokens + ((t - b.at) / 1000) * perSec);
      b.at = t;
      if (b.tokens < 1) return name;
      b.tokens -= 1;
      return null;
    },
  };
}

module.exports = { createEventLimiter, bucketOf, BUCKETS };
