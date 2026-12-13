'use strict';
/**
 * Where the engine runs (client WASM now, native process later, FakeTransport in tests).
 *   send(request, graceMs)        submit search (one job at a time)
 *   onEvent(cb) -> unsubscribe    engine output, one event per call
 *   stop()                       ask the engine to stop thinking (STOP) — it still emits a move
 *   reset()                      discard in-flight output and restore a clean engine (called after error/timeout)
 *   close()                      release the engine
 */
class EngineTransport {
  send() { throw new Error('not implemented'); }
  onEvent() { throw new Error('not implemented'); }
  stop() {}
  reset() {}
  close() {}
}
module.exports = { EngineTransport };
