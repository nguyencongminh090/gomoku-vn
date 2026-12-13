'use strict';
const { EngineTransport } = require('./EngineTransport');

/**
 * Scripted transport. `script` = one entry per send(): object[] | (request, n) => object[] | null (silence).
 * `stopReply`: events emitted when stop() is called. Events are delivered asynchronously, one per tick.
 */
class FakeTransport extends EngineTransport {
  constructor(script = [], { stopReply = null } = {}) {
    super();
    this.script = script; this.stopReply = stopReply;
    this.sent = []; this.stops = 0; this.resets = 0; this.closed = false; this._cbs = new Set();
  }
  send(request) {
    const n = this.sent.length;
    this.sent.push(request);
    const entry = this.script[Math.min(n, this.script.length - 1)];
    const out = typeof entry === 'function' ? entry(request, n) : entry;
    if (out) this._emit(out);
  }
  onEvent(cb) { this._cbs.add(cb); return () => this._cbs.delete(cb); }
  stop() { this.stops++; if (this.stopReply) this._emit(this.stopReply); }
  reset() { this.resets++; }
  close() { this.closed = true; }
  _emit(events) {
    setImmediate(() => events.forEach((event) => { for (const cb of [...this._cbs]) cb(event); }));
  }
}
module.exports = { FakeTransport };
