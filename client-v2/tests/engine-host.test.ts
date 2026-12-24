import { afterEach, expect, test, vi } from 'vitest';
import { ENGINE_TOKEN_HEADER, ENGINE_WORKER_URL, EngineHost, probeCapabilities } from '../src/shared/js/engine/engine-host.js';

afterEach(() => { vi.useRealTimers(); });

async function setup() {
  vi.useFakeTimers();
  const handlers = new Map();
  const files = { js: 'r.js', wasm: 'r.wasm', data: 'r.data', profile: 'rapfi-v3.ext',
    transport: 'worker_transport.js', gomoJs: 'gomo.js', gomoWasm: 'gomo.wasm' };
  const socket = {
    emit: vi.fn((name, _data, ack?) => {
      if (name === 'engine:request') ack({ ok: true, leaseId: 'L', base: '/engine/b/', token: 'token', files });
    }),
    on: handlers.set.bind(handlers), off: handlers.delete.bind(handlers),
  };
  class WorkerStub {
    onmessage = (_e: { data: object }) => {};
    terminate = vi.fn();
    postMessage = vi.fn((msg) => {
      if (msg.type === 'init') this.onmessage({ data: { type: 'ready' } });
    });
  }
  const fetchImpl = vi.fn(async () => ({ ok: true, text: () => 'script', arrayBuffer: () => new ArrayBuffer(1) }));
  const host = new EngineHost(socket, { fetchImpl, WorkerCtor: WorkerStub, probe: () => ({ wasm: true, simd: true }) });
  await host.start({ purpose: 'analysis' });
  const worker = host.worker as unknown as WorkerStub;
  const job = { leaseId: 'L', jobId: 'J', request: { limits: { turnTimeMs: 500 } }, graceMs: 1500 };
  handlers.get('engine:job')(job);
  return { worker, socket, fetchImpl, host };
}

test('page terminates a blocked Worker after turn time + grace, then reuses leased files', async () => {
  const { worker, socket, fetchImpl, host } = await setup();
  vi.advanceTimersByTime(1999);
  expect(worker.terminate).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(socket.emit).toHaveBeenCalledWith('engine:error', { leaseId: 'L', jobId: 'J', code: 'ENGINE_TIMEOUT' });
  expect(host.worker).not.toBe(worker);
  expect(fetchImpl).toHaveBeenCalledTimes(7);
  expect(fetchImpl).toHaveBeenCalledWith('/engine/b/gomo.wasm', expect.objectContaining({ headers: { 'X-Engine-Token': 'token' } }));
  host.dispose();
});

test('only current events flush before done and the timer is cleared', async () => {
  const { worker, socket, host } = await setup();
  worker.onmessage({ data: { type: 'event', jobId: 'old', event: {} } });
  worker.onmessage({ data: { type: 'event', jobId: 'J', event: { rank: 1 } } });
  const finalStats = { totalNodes: 5000012, timeMs: 7500, reason: 'nodes' };
  worker.onmessage({ data: { type: 'done', jobId: 'J', coord: { x: 1, y: 2 }, finalStats } });
  vi.advanceTimersByTime(2500);
  expect(socket.emit.mock.calls.slice(-2)).toEqual([
    ['engine:event', { leaseId: 'L', jobId: 'J', events: [{ rank: 1 }] }],
    ['engine:done', { leaseId: 'L', jobId: 'J', coord: { x: 1, y: 2 }, finalStats }],
  ]);
  expect(worker.terminate).not.toHaveBeenCalled();
  host.dispose();
});

test('ending a lease aborts its downloads, drops bytes and forces a fresh fetch', async () => {
  const { host, fetchImpl, worker } = await setup();
  const options = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
  expect(options.cache).toBe('no-store');
  host.dispose();
  expect(options.signal?.aborted).toBe(true);
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(host._files).toBeNull();
  await host.start({ purpose: 'analysis' });
  expect(fetchImpl).toHaveBeenCalledTimes(14);
  host.dispose();
});

// #672, engine-host: lease, load, stop and teardown on the current job protocol. v1's "reuse the cached files after a
// disconnect" is gone on purpose: ending a lease drops the bytes (the test above).
class Socket {
  connected = true;
  sent: Array<[string, any]> = [];
  reply: any = null;
  h = new Map<string, (d?: any) => void>();
  on(ev: string, fn: (d?: any) => void) { this.h.set(ev, fn); }
  off(ev: string) { this.h.delete(ev); }
  emit(ev: string, data: any, ack?: (r: any) => void) { this.sent.push([ev, data]); if (ev === 'engine:request') void Promise.resolve().then(() => ack!(this.reply)); }
  server(ev: string, d?: object) { this.h.get(ev)?.(d); }
  of(ev: string) { return this.sent.filter(([e]) => e === ev).map(([, d]) => d); }
}
let workers: FakeWorker[] = [];
class FakeWorker {
  onmessage = (_e: { data: object }) => {};
  onerror = () => {};
  posted: any[] = [];
  terminated = false;
  constructor(public url: string) { workers.push(this); }
  postMessage(m: object) { this.posted.push(m); }
  terminate() { this.terminated = true; }
  out(data: object) { this.onmessage({ data }); }
}
const GRANT = {
  ok: true, leaseId: 'L1', token: 'TOK', variant: 'single', base: '/engine/abc/',
  files: { js: 'r.js', wasm: 'r.wasm', data: 'r.data', profile: 'p.ext', transport: 't.js', gomoJs: 'g.js', gomoWasm: 'g.wasm' },
};
const ok = async () => ({ ok: true, text: async () => 'g', arrayBuffer: async () => new ArrayBuffer(4) });
const tick = () => new Promise((r) => setTimeout(r, 0));
function lease({ fetch = ok as any, threads = false, grant = GRANT as object, simd = true } = {}) {
  workers = [];
  const socket = new Socket();
  socket.reply = grant;
  const fetchImpl = vi.fn(fetch);
  const host = new EngineHost(socket, { WorkerCtor: FakeWorker as never, fetchImpl, flushMs: 10, probe: () => ({ wasm: true, simd, threads }) });
  return { socket, fetchImpl, host };
}
const spawned = async (n = 1) => { for (let i = 0; i < 50 && workers.length < n; i++) await tick(); return workers[n - 1]!; };
async function ready(x = lease()) {
  const p = x.host.start({ purpose: 'opponent', gameId: 'g1' as never });
  (await spawned()).out({ type: 'ready' });
  return { ...x, result: await p, worker: workers[0]! };
}
const job = (socket: Socket, jobId = 'J1', leaseId = 'L1') => socket.server('engine:job', { leaseId, jobId, request: { limits: { turnTimeMs: 60_000 } }, graceMs: 0 });

test('start: one request, every file with the token in a header only, a versioned worker, then engine:ready', async () => {
  const x = await ready();
  expect(x.result).toEqual({ ok: true, leaseId: 'L1' });
  expect(x.socket.of('engine:request')).toEqual([{ purpose: 'opponent', gameId: 'g1', variant: 'single' }]);
  expect(x.fetchImpl.mock.calls.map(([u]) => u).sort()).toEqual(Object.values(GRANT.files).map((f) => '/engine/abc/' + f).sort());
  for (const [url, init] of x.fetchImpl.mock.calls as unknown as Array<[string, any]>) {
    expect(url).not.toContain('TOK');
    expect(init.headers[ENGINE_TOKEN_HEADER]).toBe('TOK');
  }
  expect(x.worker.url).toBe(ENGINE_WORKER_URL);
  expect(ENGINE_WORKER_URL).toMatch(/\?v=[0-9a-f]{8}$/);
  expect(x.worker.posted[0]).toMatchObject({ type: 'init', variant: 'single', dataName: 'r.data' });
  expect(x.socket.of('engine:ready')).toEqual([{ leaseId: 'L1', info: { variant: 'single', cores: expect.any(Number) } }]);
  expect(await x.host.start({ purpose: 'opponent' })).toEqual({ ok: false, code: 'ENGINE_HOST_BUSY' });
});

test('start refused: no SIMD sends nothing; a server refusal is passed through and leaves no listeners', async () => {
  const bare = lease({ simd: false });
  expect(await bare.host.start({ purpose: 'opponent' })).toEqual({ ok: false, code: 'ENGINE_UNSUPPORTED' });
  expect(bare.socket.sent).toEqual([]);
  const x = lease({ grant: { ok: false, code: 'ENGINE_FORBIDDEN' } });
  expect(await x.host.start({ purpose: 'opponent' })).toEqual({ ok: false, code: 'ENGINE_FORBIDDEN' });
  expect([x.host.state, x.socket.h.size]).toEqual(['idle', 0]);
});

test('a failed download or a worker that will not load is reported and the lease ended', async () => {
  const x = lease({ fetch: async () => ({ ok: false, status: 403 }) });
  expect(await x.host.start({ purpose: 'opponent' })).toEqual({ ok: false, code: 'ENGINE_LOAD_FAILED' });
  expect(x.socket.of('engine:error')).toEqual([{ leaseId: 'L1', code: 'ENGINE_LOAD_FAILED' }]);
  expect([x.host.state, x.socket.h.size]).toEqual(['ended', 0]);
  const y = lease();
  const p = y.host.start({ purpose: 'opponent' });
  (await spawned()).out({ type: 'error', text: 'CompileError' });
  expect(await p).toEqual({ ok: false, code: 'ENGINE_LOAD_FAILED' });
  expect(workers[0]!.terminated).toBe(true);
});

test.each([
  ['engine:end', (x: ReturnType<typeof lease>) => x.socket.server('engine:end', { leaseId: 'L1' }), 1],
  ['dispose, twice (#587)', (x: ReturnType<typeof lease>) => { x.host.dispose(); x.host.dispose(); }, 1],
  ['dispose on a dead socket', (x: ReturnType<typeof lease>) => { x.socket.connected = false; x.host.dispose(); }, 0],
])('%s while the worker loads: terminated, never ready, lease given back %#', async (_n, stop, released) => {
  const x = lease();
  const p = x.host.start({ purpose: 'analysis' });
  await spawned();
  stop(x);
  expect(await p).toEqual({ ok: false, code: 'ENGINE_ENDED' });
  expect(workers[0]!.terminated).toBe(true);
  expect(x.socket.of('engine:ready')).toEqual([]);
  expect(x.socket.of('engine:release')).toHaveLength(released);
});

test('#587: disposed while downloading makes no worker; while still asking, the late lease is handed back untouched', async () => {
  const waiting: Array<(v: unknown) => void> = [];
  const x = lease({ fetch: () => new Promise((r) => { waiting.push(r); }) });
  const p = x.host.start({ purpose: 'analysis' });
  for (let i = 0; i < 50 && waiting.length < 7; i++) await tick();
  x.host.dispose();
  expect(x.socket.of('engine:release')).toEqual([{ leaseId: 'L1' }]);
  for (const r of waiting) r(await ok());
  expect(await p).toEqual({ ok: false, code: 'ENGINE_ENDED' });
  expect(workers).toHaveLength(0);
  const y = lease();
  const q = y.host.start({ purpose: 'analysis' });
  y.host.dispose();
  expect(await q).toEqual({ ok: false, code: 'ENGINE_ENDED' });
  expect(y.socket.of('engine:release')).toEqual([{ leaseId: 'L1' }]);
  expect([y.fetchImpl.mock.calls.length, workers.length, y.socket.h.size]).toEqual([0, 0, 0]);
});

test('job relay: another lease is ignored; events go out on a timer and at 256', async () => {
  const x = await ready();
  job(x.socket, 'J0', 'OTHER');
  x.socket.server('engine:end', { leaseId: 'OTHER' });
  expect([x.worker.posted.length, x.host.state]).toEqual([1, 'ready']);
  job(x.socket);
  x.worker.out({ type: 'event', jobId: 'J1', event: 0 });
  expect(x.socket.of('engine:event')).toEqual([]);
  await new Promise((r) => setTimeout(r, 30));
  expect(x.socket.of('engine:event')).toEqual([{ leaseId: 'L1', jobId: 'J1', events: [0] }]);
  for (let i = 0; i < 256; i++) x.worker.out({ type: 'event', jobId: 'J1', event: i });
  expect(x.socket.of('engine:event')[1].events).toHaveLength(256);
  x.host.dispose();
});

test('stop: soft goes to the worker; hard replaces it from the held files; another job’s stop is ignored', async () => {
  const x = await ready();
  job(x.socket);
  x.socket.server('engine:stop', { leaseId: 'L1', jobId: 'J0', hard: true });
  x.socket.server('engine:stop', { leaseId: 'L1', jobId: 'J1' });
  expect([workers.length, x.worker.posted.at(-1)]).toEqual([1, { type: 'stop', jobId: 'J1' }]);
  x.socket.server('engine:stop', { leaseId: 'L1', jobId: 'J1', hard: true });
  expect(x.worker.terminated).toBe(true);
  expect(workers[1]!.posted[0]).toMatchObject({ type: 'init' });
  expect(x.fetchImpl).toHaveBeenCalledTimes(7);
  x.worker.out({ type: 'done', jobId: 'J1', coord: { x: 1, y: 1 } });
  expect(x.socket.of('engine:done')).toEqual([]);
  x.host.dispose();
});

test('a crash mid-job is reported with the job and the worker replaced; engine:end and a disconnect tear all down', async () => {
  for (const [ev, data] of [['engine:end', { leaseId: 'L1' }], ['disconnect', undefined]] as const) {
    const x = await ready();
    job(x.socket);
    x.worker.out({ type: 'exit' });
    expect(x.socket.of('engine:error')).toEqual([{ leaseId: 'L1', jobId: 'J1', code: 'ENGINE_CLIENT_CRASH' }]);
    expect(workers).toHaveLength(2);
    x.socket.server(ev, data);
    expect([workers[1]!.terminated, x.host.state, x.socket.h.size]).toEqual([true, 'ended', 0]);
  }
});

test('capabilities: no WebAssembly or a throwing validate is unsupported; threads need an isolated page (#408)', () => {
  const v = { validate: () => true };
  const probe = probeCapabilities as (wa: object, g: object) => ReturnType<typeof probeCapabilities>; // stand-ins for WebAssembly and globalThis
  const SharedArrayBuffer = function SAB() {};
  expect(probeCapabilities(null as never)).toEqual({ wasm: false, simd: false, threads: false });
  expect(probe({ validate: () => { throw new Error("x"); } }, {})).toEqual({ wasm: true, simd: false, threads: false });
  expect(probe(v, { crossOriginIsolated: true, SharedArrayBuffer }).threads).toBe(true);
  expect(probe(v, { crossOriginIsolated: false, SharedArrayBuffer }).threads).toBe(false);
  expect(probe(v, { crossOriginIsolated: true }).threads).toBe(false);
});

test.each([['multi', 'multi'], ['single', 'single']])('#408: an isolated page asks for multi; the server answers %s and the host runs %s', async (granted, runs) => {
  const x = await ready(lease({ threads: true, grant: { ...GRANT, variant: granted } }));
  expect(x.socket.of('engine:request')[0].variant).toBe('multi');
  expect([x.host.variant, x.worker.posted[0].variant]).toEqual([runs, runs]);
  x.host.dispose();
});
