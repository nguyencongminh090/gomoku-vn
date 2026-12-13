// spike.worker.js (classic Worker). Hosts Rapfi exactly like public/js/engine/engine.worker.js and, when
// init.gomo is set, also gomo.wasm + WorkerTransport in the SAME Worker (ADR-06/07: one module pair per Worker).
// build.sh prepends the classic transport (WorkerTransport, joinUnit), so they are globals here.
//
// page -> worker  {type:'init', variant, glue, wasm, data, dataName, gomo?:{glueUrl, wasm, profile, terminateHook?}}
//                 {type:'cmd', text}            raw unit straight to Rapfi (the legacy path)
//                 {type:'gomo', id, call, args} a WorkerTransport method (libgomo path)
// worker -> page  {type:'ready', initMs} {type:'line', text, t} {type:'event', json, t} {type:'result', id, result}
//                 {type:'error', text}
'use strict';
let engine = null;
let transport = null;
let gomoMod = null;
let sent = [];          // units that reached Rapfi, for assertions
const pending = [];
const post = (m) => self.postMessage(m);
const now = () => performance.now();

self.onmessage = (e) => {
  const msg = e.data || {};
  if (msg.type === 'init') init(msg);
  else if (msg.type === 'cmd') { if (engine) { sent.push(msg.text); engine.sendCommand(msg.text); } else pending.push(msg.text); }
  else if (msg.type === 'gomo') {
    let result; let error = null;
    try {
      if (msg.call === 'sent') { result = sent; sent = []; }
      else if (msg.call === 'gomoMemory') result = gomoMod.HEAPU8.length;
      else if (msg.call === 'terminateSelf') { transport.terminate(); result = { ok: true }; }
      else result = transport[msg.call](...(msg.args || []));
    } catch (err) { error = String(err && err.message ? err.message : err); }
    post({ type: 'result', id: msg.id, result, error });
  }
};

async function init({ variant, glue, wasm, data, dataName, gomo }) {
  const t0 = now();
  try {
    const url = URL.createObjectURL(new Blob([glue], { type: 'text/javascript' }));
    if (variant === 'multi') {
      const RealWorker = self.Worker;
      if (typeof RealWorker !== 'function' || typeof SharedArrayBuffer !== 'function') throw new Error('no threads');
      self.Worker = function EngineThread(scriptUrl, opts) { return new RealWorker(opts && opts.name === 'em-pthread' ? url : scriptUrl, opts); };
    }
    importScripts(url);
    if (variant !== 'multi') URL.revokeObjectURL(url);
  } catch (err) { post({ type: 'error', text: `load: ${err && err.message}` }); return; }
  try {
    engine = await self.Rapfi({
      locateFile: (p) => p,
      instantiateWasm: (imports, done) => {
        WebAssembly.instantiate(wasm, imports).then((r) => done(r.instance, r.module), (err) => post({ type: 'error', text: `wasm: ${err && err.message}` }));
        return {};
      },
      getPreloadedPackage: (name) => (name === dataName ? data : null),
      onReceiveStdout: (text) => { post({ type: 'line', text, t: now() }); if (transport) transport.onEngineLine(text); },
      onReceiveStderr: () => {},
      onExit: (code) => post({ type: 'exit', code }),
      setStatus: () => {},
    });
    if (gomo) {
      importScripts(gomo.glueUrl);
      const mod = await self.createGomoModule({ wasmBinary: gomo.wasm });
      gomoMod = mod;
      transport = new WorkerTransport({
        module: mod, profileText: gomo.profile,
        sendCommand: (unit) => { sent.push(unit); engine.sendCommand(unit); },
        onEvent: (ev) => post({ type: 'event', json: ev, t: now() }),
        terminate: () => post({ type: 'terminated' }),
      });
    }
    post({ type: 'ready', initMs: now() - t0 });
    for (const text of pending.splice(0)) engine.sendCommand(text);
  } catch (err) { post({ type: 'error', text: String(err && err.stack ? err.stack : err) }); }
}
