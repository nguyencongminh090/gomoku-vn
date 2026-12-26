'use strict';

/**
 * metrics.js — in-process RED counters + move-latency window (#526).
 *
 * No deps, no PII: counters only, plus a fixed ring of the last WINDOW accepted-move HANDLER times
 * (onMove entry → game:moved2 broadcast + ack queued). Percentiles are computed only when a snapshot
 * is read, so the move hot path pays one array store per move.
 *
 * Handler time alone cannot show a blocked event loop: a move packet waiting behind sync SQLite / GC
 * sits in the socket buffer BEFORE onMove runs. That wait is the event-loop delay, sampled by Node's
 * built-in perf_hooks.monitorEventLoopDelay (libuv timer, no dependency) and reset on each read.
 * The SLO is on their sum: what one more move would wait + take.
 *
 * Read via the loopback-only metrics listener (server/routes/health.js), never a public route.
 */

const { monitorEventLoopDelay } = require('perf_hooks');

const WINDOW = 2048;
const LOOP_RESOLUTION_MS = 10;
// SLO (#526, docs/knowledge/observability-slo.md): move handler p99 + event-loop delay p99 ≤ this.
const MOVE_P99_SLO_MS = Number(process.env.MOVE_P99_SLO_MS) > 0 ? Number(process.env.MOVE_P99_SLO_MS) : 20;

function createMetrics({ now = Date.now, window = WINDOW, loopDelay = true } = {}) {
  const startedAt = now();
  // The histogram's samples include the timer resolution itself; report only the excess.
  const loop = loopDelay ? monitorEventLoopDelay({ resolution: LOOP_RESOLUTION_MS }) : null;
  if (loop) loop.enable();
  const loopMs = (ns) => Math.max(0, ns / 1e6 - LOOP_RESOLUTION_MS);
  const ring = new Float64Array(window);
  let ringLen = 0;
  let ringPos = 0;
  const counters = {
    movesAccepted: 0,
    movesRejected: 0,
    socketHandlerErrors: 0,
    socketRateLimited: 0, // #528 events dropped by a per-socket token bucket
    http5xx: 0,
    readsRefused: 0, // #730 page reads answered 503 because the line was too long
    uncaught: 0,
  };
  // moves/min: per-minute buckets of the last 5 minutes (index = minute % 5).
  const minuteBuckets = new Array(5).fill(null).map(() => ({ minute: -1, n: 0 }));

  function bumpMinute(t) {
    const m = Math.floor(t / 60000);
    const b = minuteBuckets[m % 5];
    if (b.minute !== m) { b.minute = m; b.n = 0; }
    b.n++;
  }

  return {
    /** One accepted move took `ms` from packet arrival to broadcast+ack. */
    recordMove(ms) {
      counters.movesAccepted++;
      bumpMinute(now());
      if (!Number.isFinite(ms) || ms < 0) return;
      ring[ringPos] = ms;
      ringPos = (ringPos + 1) % window;
      if (ringLen < window) ringLen++;
    },
    moveRejected() { counters.movesRejected++; },
    socketHandlerError() { counters.socketHandlerErrors++; },
    socketRateLimited() { counters.socketRateLimited++; },
    http5xx() { counters.http5xx++; },
    readRefused() { counters.readsRefused++; },
    uncaught() { counters.uncaught++; },

    /** Stop the loop-delay sampler (tests). */
    close() { if (loop) loop.disable(); },

    /** @param {{sockets?: number}} live — values read at snapshot time (e.g. io socket count) */
    snapshot(live = {}) {
      const t = now();
      const sorted = Array.from(ring.subarray(0, ringLen)).sort((a, b) => a - b);
      const curMinute = Math.floor(t / 60000);
      // last full minute (the current one is still filling)
      const prev = minuteBuckets[(curMinute - 1) % 5];
      const p99 = percentile(sorted, 99);
      let eventLoopMs = null;
      if (loop && loop.count > 0) {
        eventLoopMs = { p50: round(loopMs(loop.percentile(50))), p99: round(loopMs(loop.percentile(99))), max: round(loopMs(loop.max)) };
        loop.reset(); // window = since the previous read (the probe reads every 2 min)
      }
      const budget = p99 === null && !eventLoopMs ? null : (p99 || 0) + (eventLoopMs ? eventLoopMs.p99 : 0);
      return {
        uptimeS: Math.round((t - startedAt) / 1000),
        sockets: live.sockets ?? null,
        movesPerMin: prev.minute === curMinute - 1 ? prev.n : 0,
        ...counters,
        moveMs: {
          n: sorted.length,
          p50: round(percentile(sorted, 50)),
          p99: round(p99),
          max: round(sorted.length ? sorted[sorted.length - 1] : null),
        },
        eventLoopMs,
        // moveDelayP99Ms = handler p99 + loop-delay p99 (upper bound of what a move waits + takes)
        slo: { targetMs: MOVE_P99_SLO_MS, moveDelayP99Ms: round(budget), ok: budget === null ? null : budget <= MOVE_P99_SLO_MS },
      };
    },
  };
}

/** Nearest-rank percentile of an ascending array; null when empty. */
function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

function round(v) { return v === null ? null : Math.round(v * 100) / 100; }

// Process-wide instance used by the server; tests build their own via createMetrics().
const metrics = createMetrics();

module.exports = { metrics, createMetrics, percentile, MOVE_P99_SLO_MS };
