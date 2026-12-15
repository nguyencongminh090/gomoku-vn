import { afterEach, expect, test, vi } from 'vitest';
import { EngineHost } from '../src/shared/js/engine/engine-host.js';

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
