// Server owns the lease and jobs. The classic Worker hosts libgomo and Rapfi.
export const ENGINE_WORKER_URL = '/js/engine/engine.worker.js?v=f20d84d8';
export const ENGINE_TOKEN_HEADER = 'X-Engine-Token';
const MAX_BATCH = 256; // = server CLIENT_LIMITS.eventsPerBatch
const REQUEST_TIMEOUT_MS = 15000;
const LOAD_TIMEOUT_MS = 90000;

// Smallest module using a v128 op: validates only where WASM SIMD is supported.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/** → { wasm, simd, threads }. threads = the multi build can run here (SharedArrayBuffer on an isolated page). */
export function probeCapabilities(WA = globalThis.WebAssembly, g = globalThis) {
  if (!WA || typeof WA.validate !== 'function') return { wasm: false, simd: false, threads: false };
  let simd = false;
  try { simd = WA.validate(SIMD_PROBE); } catch (_) { simd = false; }
  const threads = !!(g && g.crossOriginIsolated === true && typeof g.SharedArrayBuffer === 'function');
  return { wasm: true, simd, threads };
}

export class EngineHost {
  constructor(socket, opts = {}) {
    this.socket = socket;
    this.WorkerCtor = opts.WorkerCtor || globalThis.Worker;
    this.fetchImpl = opts.fetchImpl || ((...a) => globalThis.fetch(...a));
    this.workerUrl = opts.workerUrl || ENGINE_WORKER_URL;
    this.flushMs = opts.flushMs ?? 100;
    this.probe = opts.probe || probeCapabilities;
    this.onState = opts.onState || (() => {});
    this.state = 'idle';
    this.variant = null;
    this.leaseId = null;
    this.jobId = null;
    this.worker = null;
    this._files = null;
    this._batch = [];
    this._flushTimer = null;
    this._handlers = null;
    this._gen = 0; // bumped by dispose(): a start() still running under an older value is cancelled (#587)
  }

  _set(state) { this.state = state; this.onState(state); }

  /** → { ok:true, leaseId } | { ok:false, code } */
  async start({ purpose, gameId = null, takeover = false, mode = undefined, preset = undefined, source = undefined }) {
    if (this.state !== 'idle' && this.state !== 'ended') return { ok: false, code: 'ENGINE_HOST_BUSY' };
    const caps = this.probe();
    if (!caps.wasm || !caps.simd) return { ok: false, code: 'ENGINE_UNSUPPORTED' };
    const gen = this._gen;
    this._set('requesting');
    const req = { purpose, gameId, variant: caps.threads ? 'multi' : 'single' };
    if (purpose === 'accuracy') Object.assign(req, { mode, preset, source });
    if (takeover) req.takeover = true;
    const grant = await this._request(req);
    if (gen !== this._gen) { // disposed while asking: hand a late lease straight back, start nothing
      if (grant && grant.ok) this.socket.emit('engine:release', { leaseId: grant.leaseId });
      return { ok: false, code: 'ENGINE_ENDED' };
    }
    if (!grant || !grant.ok) { this._set('idle'); return { ok: false, code: (grant && grant.code) || 'ENGINE_REQUEST_FAILED' }; }
    this.leaseId = grant.leaseId;
    this.variant = grant.variant === 'multi' && caps.threads ? 'multi' : 'single'; // the server may downgrade
    this._download = new AbortController();
    this._listen();
    this._set('loading');
    try {
      const files = await this._fetchFiles(grant);
      if (gen !== this._gen) return { ok: false, code: 'ENGINE_ENDED' }; // disposed while downloading: no worker
      this._files = files;
      await this._spawn();
    } catch (e) {
      if (gen !== this._gen || this.leaseId !== grant.leaseId) return { ok: false, code: 'ENGINE_ENDED' };
      this.socket.emit('engine:error', { leaseId: grant.leaseId, code: 'ENGINE_LOAD_FAILED' });
      this.dispose();
      return { ok: false, code: 'ENGINE_LOAD_FAILED' };
    }
    if (gen !== this._gen || this.leaseId !== grant.leaseId) return { ok: false, code: 'ENGINE_ENDED' }; // ended while loading
    const cores = (globalThis.navigator && globalThis.navigator.hardwareConcurrency) || 1;
    this.socket.emit('engine:ready', { leaseId: this.leaseId, info: { variant: this.variant, cores } });
    this._set('ready');
    return { ok: true, leaseId: this.leaseId };
  }

  _request(payload) {
    return new Promise((resolve) => {
      let expired = false;
      const t = setTimeout(() => { expired = true; resolve({ ok: false, code: 'ENGINE_REQUEST_TIMEOUT' }); }, REQUEST_TIMEOUT_MS);
      this.socket.emit('engine:request', payload, (res) => {
        clearTimeout(t);
        if (expired && res?.ok) this.socket.emit('engine:release', { leaseId: res.leaseId });
        else resolve(res);
      });
    });
  }

  async _fetchFiles(grant) {
    const get = async (name, kind) => {
      const url = grant.base + name;
      const res = await this.fetchImpl(url, { headers: { [ENGINE_TOKEN_HEADER]: grant.token }, credentials: 'same-origin', cache: 'no-store', signal: this._download.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${name}`);
      const body = kind === 'text' ? await res.text() : await res.arrayBuffer();
      return body;
    };
    const f = grant.files;
    const [glue, wasm, data, gomoJs, gomoWasm, transport, profile] = await Promise.all([
      get(f.js, 'text'), get(f.wasm, 'bin'), get(f.data, 'bin'), get(f.gomoJs, 'text'),
      get(f.gomoWasm, 'bin'), get(f.transport, 'text'), get(f.profile, 'text'),
    ]);
    return { glue, wasm, data, dataName: f.data, gomo: { glue: gomoJs, wasm: gomoWasm, transport, profile } };
  }

  /** New worker from the cached files. Resolves on its 'ready'. */
  _spawn() {
    this._kill();
    const w = new this.WorkerCtor(this.workerUrl);
    this.worker = w;
    return new Promise((resolve, reject) => {
      let settled = false;
      const t = setTimeout(() => { if (!settled && w === this.worker) { settled = true; reject(new Error('load timeout')); } }, LOAD_TIMEOUT_MS);
      // Replaced/terminated before 'ready': settle as cancelled so nobody waits forever.
      this._cancelSpawn = () => {
        if (settled) return;
        settled = true; clearTimeout(t);
        reject(Object.assign(new Error('cancelled'), { cancelled: true }));
      };
      w.onmessage = (e) => {
        if (w !== this.worker) return;
        const msg = e.data || {};
        if (msg.type === 'ready') { if (!settled) { settled = true; clearTimeout(t); resolve(); } }
        else if (msg.type === 'event' || msg.type === 'done') this._onEvent(msg);
        else if (msg.type === 'error' || msg.type === 'exit') {
          if (!settled) { settled = true; clearTimeout(t); reject(new Error(msg.text || 'exit')); } else this._crash(msg.code);
        }
      };
      w.onerror = () => {
        if (w !== this.worker) return;
        if (!settled) { settled = true; clearTimeout(t); reject(new Error('worker error')); } else this._crash();
      };
      w.postMessage({ type: 'init', variant: this.variant, ...this._files });
    });
  }

  _kill() {
    clearTimeout(this._deadline);
    clearTimeout(this._flushTimer);
    this._flushTimer = null;
    if (this._cancelSpawn) { this._cancelSpawn(); this._cancelSpawn = null; }
    if (this.worker) { try { this.worker.terminate(); } catch (_) { /* gone */ } }
    this.worker = null;
  }

  _crash(code = 'ENGINE_CLIENT_CRASH') {
    if (!this.leaseId) return;
    this.socket.emit('engine:error', { leaseId: this.leaseId, jobId: this.jobId, code });
    this.jobId = null;
    this._batch = [];
    this._respawn();
  }

  _respawn() {
    this._spawn().catch((e) => {
      if (e && e.cancelled) return;
      if (!this.leaseId) return;
      this.socket.emit('engine:error', { leaseId: this.leaseId, code: 'ENGINE_LOAD_FAILED' });
      this.dispose();
    });
  }

  _onEvent(msg) {
    if (!this.jobId || msg.jobId !== this.jobId) return;
    if (msg.type === 'done') {
      clearTimeout(this._deadline);
      this._flush();
      const jobId = this.jobId;
      this.jobId = null;
      this.socket.emit('engine:done', { leaseId: this.leaseId, jobId, coord: msg.coord, finalStats: msg.finalStats });
      return;
    }
    this._batch.push(msg.event);
    if (this._batch.length >= MAX_BATCH) this._flush();
    else if (!this._flushTimer) this._flushTimer = setTimeout(() => this._flush(), this.flushMs);
  }

  _flush() {
    clearTimeout(this._flushTimer);
    this._flushTimer = null;
    if (!this._batch.length || !this.jobId) { this._batch = []; return; }
    const events = this._batch;
    this._batch = [];
    this.socket.emit('engine:event', { leaseId: this.leaseId, jobId: this.jobId, events });
  }

  _listen() {
    const mine = (p) => p && p.leaseId === this.leaseId;
    this._handlers = {
      'engine:job': (p) => {
        if (!mine(p) || !p.request || !this.worker) return;
        this._flush();
        this.jobId = p.jobId;
        clearTimeout(this._deadline);
        this._deadline = setTimeout(() => {
          if (this.jobId === p.jobId) this._crash('ENGINE_TIMEOUT');
        }, p.request.limits.turnTimeMs + p.graceMs);
        this.worker.postMessage({ type: 'job', jobId: p.jobId, request: p.request });
      },
      'engine:stop': (p) => {
        if (!mine(p) || p.jobId !== this.jobId) return;
        if (!p.hard && this.worker) {
          this.worker.postMessage({ type: 'stop', jobId: p.jobId });
          return;
        }
        this.jobId = null;
        this._batch = [];
        clearTimeout(this._flushTimer); this._flushTimer = null;
        this._respawn();
      },
      'engine:end': (p) => { if (mine(p)) this.dispose(); },
      disconnect: () => this.dispose(), // the server ended the lease with the socket; start() again after reconnect
    };
    for (const [ev, fn] of Object.entries(this._handlers)) this.socket.on(ev, fn);
  }

  /** Terminate the worker, cancel a running start(), give the lease back and forget it. Safe to call repeatedly. */
  dispose() {
    this._gen++;
    this._download?.abort();
    this._download = null;
    this._files = null;
    if (this.leaseId && this.socket.connected !== false) this.socket.emit('engine:release', { leaseId: this.leaseId });
    if (this._handlers) {
      for (const [ev, fn] of Object.entries(this._handlers)) this.socket.off(ev, fn);
      this._handlers = null;
    }
    clearTimeout(this._flushTimer); this._flushTimer = null;
    this._batch = [];
    this._kill();
    this.leaseId = null;
    this.jobId = null;
    if (this.state !== 'idle') this._set('ended');
  }
}

/** Test seam. */
