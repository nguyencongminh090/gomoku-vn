// engine.worker.js — hosts the Rapfi WebAssembly engine off the main thread (#405).
// Adapted from GomokuBoardSite/engine/engine.worker.js (MIT, same author). The page (engine-host.js) fetches
// the lease-gated files and hands them over, so this worker does no network I/O (its CSP: connect-src 'none').
//
// The single-threaded build runs a whole search inside one sendCommand(); a STOP cannot reach it, so the page
// stops a search by terminating this worker and starting a fresh one.
// The multi-threaded build (#408, cross-origin isolated pages only) searches on pthreads and accepts YXSTOP.
// Emscripten starts each pthread with `new Worker(<this script's URL>, {name:'em-pthread'})`; this worker has no
// URL for the lease-gated glue, so pthreads are pointed at the glue's blob URL instead — the glue starts itself
// when it runs as 'em-pthread'. Blob workers inherit this worker's CSP and COEP.
'use strict';

let transport;
let createTransport;
let initialized;
let stopping = false;
let timer;
let active;
let finalStats;

// Private Rapfi extension emitted once immediately before the best move.
// Keep libgomo responsible for parsing ordinary detail frames and completing the job.
function receiveLine(text) {
  const match = /^MESSAGE GVN_FINAL (\d+) (\d+) ([a-z]+)$/.exec(text.trim());
  if (match && active) {
    finalStats = { totalNodes: Number(match[1]), timeMs: Number(match[2]), reason: match[3] };
    return;
  }
  transport?.onEngineLine(text);
  checkState();
}
let failed = false;
const post = (msg) => self.postMessage(msg);

function fail(code = 'ENGINE_CLIENT_CRASH') {
  if (failed) return;
  failed = true;
  clearTimeout(timer);
  post({ type: 'error', code });
}

function checkState() {
  if (transport?.state().state === 'desynced') fail('ENGINE_DESYNC');
}

function onEvent(e) {
  if (e.type === 'error') return fail('ENGINE_DESYNC');
  if (!active || failed) return;
  if (e.type === 'bestMove') {
    clearTimeout(timer);
    post({ type: 'done', jobId: active, coord: e.coord, finalStats });
    active = null;
  } else if (e.type === 'info' && e.pvCount) {
    // Detail frames carry the same PV twice. Send only the fields used by the app.
    const { rank, score, visits, winrate, principalVariation } = e.candidates[0];
    const { type, sideToMove, pvCount, depth, nodes, elapsedMs } = e;
    post({ type: 'event', jobId: active, event: {
      type, sideToMove, pvCount, depth, nodes, elapsedMs, rank, score, visits, winrate, pv: principalVariation,
    } });
  }
}

function stop() {
  clearTimeout(timer);
  if (!active || stopping) return;
  stopping = true;
  if (!transport.stop().ok) fail();
}

self.onmessage = async ({ data: msg }) => {
  if (failed) return;
  if (msg.type === 'init') {
    initialized = init(msg).catch(() => fail());
    return;
  }
  // During respawn a queued job may arrive before the two WASM modules finish loading.
  await initialized;
  if (failed) return;
  try {
    if (msg.type === 'stop' && active === msg.jobId) return stop();
    if (msg.type !== 'job' || active) return;
    const { rules, options, position, limits } = msg.request;
    // A new handle clears optional settings (notably root exclusions) between jobs.
    transport?.destroy();
    transport = createTransport();
    stopping = false;
    finalStats = undefined;
    active = msg.jobId;
    if (transport.capabilities().canStop) timer = setTimeout(stop, limits.turnTimeMs);
    if (!transport.setRules(rules).ok || !transport.setOptions(options).ok
      || !transport.startSearch(position, limits).ok) fail();
    checkState();
  } catch { fail(); }
};

async function init({ variant, glue, wasm, data, dataName, gomo }) {
  try {
    const url = URL.createObjectURL(new Blob([glue], { type: 'text/javascript' }));
    if (variant === 'multi') {
      const RealWorker = self.Worker;
      if (typeof RealWorker !== 'function' || typeof SharedArrayBuffer !== 'function') throw new Error('no threads');
      self.Worker = function EngineThread(scriptUrl, opts) {
        return new RealWorker(opts && opts.name === 'em-pthread' ? url : scriptUrl, opts);
      };
    }
    importScripts(url);
    if (variant !== 'multi') URL.revokeObjectURL(url); // pthreads may be spawned later from it
  } catch (err) {
    post({ type: 'error', text: `load: ${err && err.message}` });
    return;
  }
  const engine = await self.Rapfi({
    locateFile: (p) => p,
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(wasm, imports).then((r) => done(r.instance, r.module), // module → pthreads
        (err) => post({ type: 'error', text: `wasm: ${err && err.message}` }));
      return {};
    },
    getPreloadedPackage: (name) => (name === dataName ? data : null),
    onReceiveStdout: receiveLine,
    onReceiveStderr: () => {},
    onExit: (code) => post({ type: 'exit', code }),
    setStatus: () => {},
  });
  for (const source of [gomo.glue, gomo.transport]) {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try { importScripts(url); } finally { URL.revokeObjectURL(url); }
  }
  const compiled = await WebAssembly.compile(gomo.wasm);
  const module = await self.createGomoModule({
    instantiateWasm: (imports, done) => done(new WebAssembly.Instance(compiled, imports), compiled),
  });
  const profileText = gomo.profile + (variant === 'single' ? '\ncapabilities can_stop=false\n' : '');
  createTransport = () => new self.WorkerTransport({
    module, profileText, onEvent, sendCommand: (unit) => engine.sendCommand(unit),
  });
  post({ type: 'ready' });
}
