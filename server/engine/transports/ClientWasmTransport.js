'use strict';
const crypto = require('crypto');
const { EngineTransport } = require('./EngineTransport');
const { ERR, EngineError } = require('../constants');

const { readInfo, readFinal, cell } = require('../EngineEvent');

const LIMITS = Object.freeze({ eventsPerBatch: 256, eventChars: 1024, eventsPerJob: 12000, moveChars: 64 });

const MAX_THREADS = 8;
/** Reported logical cores → engine threads: leave one core to the page, 1..MAX_THREADS. */
function threadsFor(cores) {
  return Number.isInteger(cores) && cores > 1 ? Math.min(MAX_THREADS, cores - 1) : 1;
}

class ClientWasmTransport extends EngineTransport {
  constructor({ leaseId, emit, limits = LIMITS, variant = 'single' }) {
    super();
    this.leaseId = leaseId;
    this._emit = emit;
    this.limits = limits;
    this.variant = variant === 'multi' ? 'multi' : 'single';
    this.threads = 1;
    this.ready = false;
    this.closed = false;
    this.inFlight = null;     // jobId
    this._count = 0;          // events received for inFlight
    this._stopSent = false;
    this._hardSent = false;
    this._cbs = new Set();
  }

  /** info = engine:ready payload info (untrusted): only `cores` is read, and only for the multi build. */
  setReady(info = {}) {
    this.ready = true;
    if (this.variant === 'multi') this.threads = threadsFor(info && info.cores);
  }

  send(request, graceMs) {
    if (this.closed) throw new EngineError(ERR.NO_LEASE, this.leaseId);
    if (!this.ready) throw new EngineError(ERR.NOT_READY, this.leaseId);
    if (this.inFlight) throw new EngineError(ERR.BUSY, this.inFlight);
    this._size = request.position.width;
    this._stm = request.position.moves.length % 2 ? 'WHITE' : 'BLACK';
    if (this.variant === 'multi') request = { ...request, options: { ...request.options, threadCount: this.threads } };
    const jobId = crypto.randomUUID();
    this.inFlight = jobId;
    this._count = 0;
    this._stopSent = false;
    this._hardSent = false;
    this._emit('engine:job', { leaseId: this.leaseId, jobId, request, graceMs });
    return jobId;
  }

  onEvent(cb) { this._cbs.add(cb); return () => this._cbs.delete(cb); }

  stop() {
    if (!this.inFlight || this.closed || this._stopSent) return;
    this._stopSent = true;
    if (this.variant === 'multi') this._emit('engine:stop', { leaseId: this.leaseId, jobId: this.inFlight, hard: false });
    // Single relies on turnTimeMs. Allow the final reply through grace before reset() terminates it.
  }

  /** After error/timeout: hard-stop the engine if needed, then forget the job so late events are dropped. */
  reset() {
    if (this.inFlight && !this.closed && !this._hardSent) this._hard();
    this.inFlight = null;
    this._count = 0;
  }

  _hard() {
    this._hardSent = true;
    this._emit('engine:stop', { leaseId: this.leaseId, jobId: this.inFlight, hard: true });
  }

  /** Lease over. An in-flight job fails now (ENGINE_ERROR → caller's fallback) instead of waiting for its deadline. */
  close() {
    if (this.closed) return;
    const busy = !!this.inFlight;
    this.closed = true;
    this.inFlight = null;
    if (busy) this._fire({ kind: 'error', code: ERR.ENGINE_ERROR });
    this._cbs.clear();
  }

  // Validate a complete batch before publishing progress. Only engine:done can finish a job.
  deliverEvents(jobId, events) {
    if (this.closed || !jobId || jobId !== this.inFlight) return 'stale';
    if (!Array.isArray(events) || events.length > this.limits.eventsPerBatch
      || this._count + events.length > this.limits.eventsPerJob) return ERR.TOO_LARGE;
    const batch = [];
    for (const e of events) {
      if (oversize(e, this.limits.eventChars)) return ERR.TOO_LARGE;
      const pv = readInfo(e, this._size, this._stm);
      if (!pv) return ERR.BAD_REQUEST;
      batch.push(pv);
    }
    this._count += batch.length;
    for (const pv of batch) this._fire(pv);
    return 'ok';
  }

  deliverDone(jobId, coord, finalStats) {
    if (this.closed || !jobId || jobId !== this.inFlight) return 'stale';
    if (oversize(coord, this.limits.moveChars)) return ERR.TOO_LARGE;
    if (!cell(coord, this._size)) return ERR.BAD_REQUEST;
    this.inFlight = null;
    const move = { kind: 'move', coord: { x: coord.x, y: coord.y } };
    if (finalStats !== undefined) move.finalStats = readFinal(finalStats);
    this._fire(move);
    return 'ok';
  }

  deliverError(jobId, code) {
    if (this.closed || !this.inFlight || (jobId && jobId !== this.inFlight)) return 'stale';
    const reason = code === ERR.DESYNC || code === ERR.TIMEOUT ? code : ERR.ENGINE_ERROR;
    this._fire({ kind: 'error', code: reason });
    return 'ok';
  }

  _fire(event) { for (const cb of [...this._cbs]) cb(event); }
}

function oversize(value, max) {
  try { return JSON.stringify(value).length > max; } catch { return true; }
}

module.exports = { ClientWasmTransport, CLIENT_LIMITS: LIMITS, threadsFor, ENGINE_MAX_THREADS: MAX_THREADS };
