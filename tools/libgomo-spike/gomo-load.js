'use strict';
// Loads gomo.wasm + the (ESM) transport into Node. Shared by the parity scripts.
const fs = require('fs');
const path = require('path');
const V = path.join(__dirname, 'vendor');

async function loadGomo() {
  const createGomoModule = require(path.join(V, 'gomo.js'));
  const mod = await createGomoModule();
  require('vm').runInThisContext(fs.readFileSync(path.join(V, 'worker_transport.js'), 'utf8')); // classic IIFE: sets globalThis.WorkerTransport
  const { WorkerTransport } = globalThis;
  const profileText = fs.readFileSync(path.join(V, 'rapfi-v3.ext'), 'utf8');
  return { mod, WorkerTransport, profileText };
}
module.exports = { loadGomo };
