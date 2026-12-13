'use strict';
// Page-side harness driven by live-run.js through page.evaluate. Each handle = one Worker = one fresh Rapfi.
const handles = new Map();
let nextId = 1;
const fetchBuf = async (u) => (await fetch(u)).arrayBuffer();
const fetchText = async (u) => (await fetch(u)).text();

async function open({ variant, gomo, profileSuffix = '' }) {
  const [glue, wasm, data] = await Promise.all([fetchText(`/engine/rapfi-${variant}-simd128.js`), fetchBuf(`/engine/rapfi-${variant}-simd128.wasm`), fetchBuf(`/engine/rapfi-${variant}-simd128.data`)]);
  const g = gomo ? { glueUrl: new URL('/gomo.js', location.href).href, wasm: await fetchBuf('/gomo.wasm'), profile: (await fetchText('/rapfi-v3.ext')) + profileSuffix } : undefined;
  const worker = new Worker('/spike.worker.js');
  const h = { id: nextId++, worker, lines: [], events: [], waiters: [], calls: new Map(), ready: null, error: null, terminated: false, exited: false };
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'line') h.lines.push({ text: m.text, t: m.t });
    else if (m.type === 'event') h.events.push({ json: m.json, t: m.t });
    else if (m.type === 'ready') h.ready = m.initMs;
    else if (m.type === 'error') h.error = m.text;
    else if (m.type === 'terminated') h.terminated = true;
    else if (m.type === 'exit') h.exited = true;
    else if (m.type === 'result') { const c = h.calls.get(m.id); if (c) { h.calls.delete(m.id); c(m); } }
    for (const w of h.waiters.slice()) w();
  };
  const t0 = performance.now();
  worker.postMessage({ type: 'init', variant, glue, wasm, data, dataName: `rapfi-${variant}-simd128.data`, gomo: g }, [wasm, data].concat(g ? [g.wasm] : []));
  await waitFor(h, () => h.ready !== null || h.error, 20000);
  if (h.error) throw new Error(h.error);
  h.openMs = performance.now() - t0;
  handles.set(h.id, h);
  return { id: h.id, initMs: h.ready, openMs: h.openMs };
}

function waitFor(h, pred, ms) {
  return new Promise((ok, fail) => {
    if (pred()) return ok(true);
    const to = setTimeout(() => { h.waiters = h.waiters.filter((w) => w !== w1); ok(false); }, ms);
    const w1 = () => { if (pred()) { clearTimeout(to); h.waiters = h.waiters.filter((w) => w !== w1); ok(true); } };
    h.waiters.push(w1);
  });
}

const gcall = (h, call, ...args) => new Promise((ok) => { const id = nextId++; h.calls.set(id, ok); h.worker.postMessage({ type: 'gomo', id, call, args }); });

const MOVE = /^\d+,\d+$/;
/** Legacy path: send units straight to Rapfi, wait for the bare move line. */
async function runLegacy(id, units, timeoutMs) {
  const h = handles.get(id); h.lines.length = 0;
  const t0 = performance.now();
  for (const text of units) h.worker.postMessage({ type: 'cmd', text });
  const ok = await waitFor(h, () => h.lines.some((l) => MOVE.test(l.text) || l.text === 'SWAP'), timeoutMs);
  return { ok, ms: performance.now() - t0, lines: h.lines.map((l) => l.text) };
}

/** libgomo path: setRules/setOptions/startSearch via the transport inside the Worker. */
async function runGomo(id, call, timeoutMs) {
  const h = handles.get(id); h.lines.length = 0; h.events.length = 0;
  const t0 = performance.now();
  const r = { setRules: (await gcall(h, 'setRules', call.rules)).result, setOptions: (await gcall(h, 'setOptions', call.options)).result };
  r.startSearch = (await gcall(h, 'startSearch', call.position, call.limits)).result;
  const done = () => h.events.some((e) => e.json.type === 'bestMove' || e.json.type === 'error');
  const ok = await waitFor(h, done, timeoutMs);
  r.sent = (await gcall(h, 'sent')).result;
  r.state = (await gcall(h, 'state')).result;
  return { ok, ms: performance.now() - t0, api: r, events: h.events.map((e) => e.json), lines: h.lines.map((l) => l.text) };
}

window.spike = { open, runLegacy, runGomo, gcall: (id, c, ...a) => gcall(handles.get(id), c, ...a), handles, waitFor: (id, ms) => 0,
  close: (id) => { const h = handles.get(id); if (h) { h.worker.terminate(); handles.delete(id); } },
  info: () => ({ isolated: self.crossOriginIsolated, sab: typeof SharedArrayBuffer, hc: navigator.hardwareConcurrency }) };
