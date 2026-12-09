import { beforeEach, describe, expect, test, vi } from 'vitest';
import { EngineManager, OTHER_TAB, type Host } from '../src/engine-manager';

const flush = () => new Promise((r) => setTimeout(r, 0));

/** navigator.locks for one exclusive lock shared by every manager of a test. */
function fakeLocks() {
  let held: { reject(e: unknown): void } | null = null;
  return {
    get held() { return !!held; },
    async request(_n: string, o: LockOptions, cb: (l: unknown) => unknown) {
      if (held && o.ifAvailable) return cb(null);
      held?.reject(new DOMException('stolen', 'AbortError'));
      return new Promise((resolve, reject) => {
        const me = { reject }; held = me;
        Promise.resolve(cb({})).then((v) => { if (held === me) held = null; resolve(v); });
      });
    },
  };
}

class FakeHost implements Host {
  state = 'idle'; leaseId: string | null = null; variant: string | null = 'multi'; worker: unknown = null; WorkerCtor: unknown = class {};
  disposed = 0; args: unknown; settle!: (r: { ok: boolean; code?: string }) => void;
  constructor(public onState: (s: string) => void) {}
  start(a: unknown) { this.args = a; return new Promise<{ ok: boolean; code?: string }>((r) => { this.settle = (v) => { if (v.ok) this.leaseId = 'L'; r(v); }; }); }
  dispose() { this.disposed++; this.leaseId = null; }
}

let locks: ReturnType<typeof fakeLocks>;
beforeEach(() => { locks = fakeLocks(); });

function tab(withLocks = true) {
  const hosts: FakeHost[] = [];
  const emit = vi.fn();
  const request = vi.fn(async (): Promise<any> => ({ ok: true, ply: 1, variant: 'multi', threads: 4, best: null, stats: null }));
  const m = new EngineManager({ createHost: (f) => { const h = new FakeHost(f); hosts.push(h); return h; }, emit, request, locks: withLocks ? locks as any : undefined });
  const up = async (takeover = false) => { const p = m.start('g', takeover); await flush(); hosts.at(-1)!.settle({ ok: true }); return p; };
  return { m, hosts, emit, request, up };
}

describe('EngineManager', () => {
  test('idle → loading → ready → searching → ready → disposed', async () => {
    const { m, request, up } = tab();
    expect(m.state.value).toBe('idle');
    const p = up();
    expect(m.state.value).toBe('loading');
    expect(await p).toBe(true);
    expect(m.state.value).toBe('ready');
    const a = m.analyze(3);
    expect(m.state.value).toBe('searching');
    expect(await a).toMatchObject({ threads: 4 });
    expect(request).toHaveBeenCalledWith('v2:analyze', { leaseId: 'L', gameId: 'g', ply: 3 }, expect.any(Number));
    m.dispose('route');
    expect([m.state.value, m.stopReason.value]).toEqual(['disposed', 'route']);
  });

  test('dispose ends worker, lease and lock, once', async () => {
    const { m, hosts, emit, up } = tab();
    await up();
    expect(locks.held).toBe(true);
    m.dispose('route'); m.dispose('hidden');
    await flush();
    expect(hosts[0]!.disposed).toBe(1);
    expect(emit.mock.calls).toEqual([['v2:engine_release', { leaseId: 'L' }]]);
    expect(locks.held).toBe(false);
    expect(m.stopReason.value).toBe('route');
  });

  test('dispose during loading: the late lease is released and no worker can be made', async () => {
    const { m, hosts, emit } = tab();
    const p = m.start('g'); await flush();
    m.dispose('route');
    expect(() => new (hosts[0]!.WorkerCtor as any)()).toThrow();
    hosts[0]!.settle({ ok: true });
    expect(await p).toBe(false);
    expect(emit).toHaveBeenCalledWith('v2:engine_release', { leaseId: 'L' });
    expect(m.state.value).toBe('disposed');
  });

  test('dispose before the lock answers leaves the lock free', async () => {
    const { m, hosts } = tab();
    const p = m.start('g');
    m.dispose('hidden');
    expect(await p).toBe(false);
    await flush();
    expect([locks.held, hosts.length]).toEqual([false, 0]);
  });

  test('second tab: refused, then takes over and the first lets go', async () => {
    const a = tab(); const b = tab();
    await a.up();
    expect(await b.m.start('g')).toBe(false);
    expect([b.m.state.value, b.m.error.value, b.hosts.length]).toEqual(['idle', OTHER_TAB, 0]);
    expect(await b.up(true)).toBe(true);
    expect(b.hosts[0]!.args).toMatchObject({ takeover: true });
    expect([a.m.state.value, a.m.stopReason.value, a.hosts[0]!.disposed]).toEqual(['disposed', 'stolen', 1]);
    expect(locks.held).toBe(true);
  });

  test('refused by the server: back to idle with the code, lock free', async () => {
    const { m, hosts } = tab();
    const p = m.start('g'); await flush();
    hosts[0]!.settle({ ok: false, code: 'ENGINE_IN_LIVE_GAME' });
    expect(await p).toBe(false);
    await flush();
    expect([m.state.value, m.error.value, locks.held]).toEqual(['idle', 'ENGINE_IN_LIVE_GAME', false]);
  });

  test('works without Web Locks; start while active and analyze while not ready do nothing', async () => {
    const { m, hosts, up } = tab(false);
    expect(await m.analyze()).toBeNull();
    await up();
    expect(await m.start('g')).toBe(false);
    expect(hosts).toHaveLength(1);
  });

  test('lease ended by the server disposes; a late answer changes nothing', async () => {
    const { m, hosts, request, up } = tab();
    await up();
    let answer!: (v: unknown) => void;
    request.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const a = m.analyze();
    hosts[0]!.onState('ended');
    answer({ ok: true });
    expect(await a).toBeNull();
    expect([m.state.value, m.stopReason.value, m.result.value]).toEqual(['disposed', 'server', null]);
  });

  test('a failed or lost analysis keeps the engine ready', async () => {
    const { m, request, up } = tab();
    await up();
    request.mockRejectedValueOnce(new Error('timeout'));
    expect(await m.analyze()).toBeNull();
    expect([m.state.value, m.error.value]).toEqual(['ready', 'ENGINE_TIMEOUT']);
  });

  test('tracks targetGameId, scopes result.gameId, and clears result/error on route or game dispose', async () => {
    const { m, hosts, request, up } = tab();
    expect(m.targetGameId).toBeNull();
    await up();
    expect(m.targetGameId).toBe('g');
    const r = await m.analyze(2);
    expect(r?.gameId).toBe('g');
    expect(m.result.value?.gameId).toBe('g');

    // User stop keeps the last result visible on the same game.
    m.dispose('user');
    expect(m.result.value?.gameId).toBe('g');

    // Route or game dispose clears stale result/error even when already inactive.
    m.dispose('route');
    expect([m.result.value, m.error.value]).toEqual([null, null]);

    // Switching to another game updates targetGameId and analyze payload.
    const p2 = m.start('g2');
    await flush();
    hosts.at(-1)!.settle({ ok: true });
    expect(await p2).toBe(true);
    expect(m.targetGameId).toBe('g2');
    const r2 = await m.analyze(4);
    expect(r2?.gameId).toBe('g2');
    expect(request).toHaveBeenLastCalledWith('v2:analyze', { leaseId: 'L', gameId: 'g2', ply: 4 }, expect.any(Number));
    m.dispose('game');
    expect([m.state.value, m.stopReason.value, m.result.value]).toEqual(['disposed', 'game', null]);
  });

  test('Web Locks SecurityError falls back to server lease enforcement instead of misreporting stolen', async () => {
    const hosts: FakeHost[] = [];
    const blockedLocks = { request: vi.fn(() => Promise.reject(new DOMException('blocked', 'SecurityError'))) };
    const m = new EngineManager({
      createHost: (f) => { const h = new FakeHost(f); hosts.push(h); return h; },
      emit: vi.fn(),
      request: vi.fn(async (): Promise<any> => ({ ok: true, ply: 1, variant: 'multi', threads: 4, best: null, stats: null })),
      locks: blockedLocks as any,
    });
    const p = m.start('g');
    await flush();
    expect(m.stopReason.value).toBeNull();
    expect(hosts).toHaveLength(1);
    hosts[0]!.settle({ ok: true });
    expect(await p).toBe(true);
    expect(m.state.value).toBe('ready');
  });

  test('route/game/socket dispose clears stale hidden/stolen/user state even when already inactive', async () => {
    // Hidden stop leaves disposed/'hidden' on the current route, then leaving the route resets to clean idle.
    const a = tab();
    await a.up();
    a.m.dispose('hidden');
    expect([a.m.state.value, a.m.stopReason.value, a.m.targetGameId]).toEqual(['disposed', 'hidden', 'g']);
    a.m.dispose('route');
    expect([a.m.state.value, a.m.stopReason.value, a.m.targetGameId]).toEqual(['idle', null, null]);

    // Stolen stop followed by logout (socket dispose) resets state so another account never sees stale stolen notice.
    const b = tab();
    const c = tab();
    await b.up();
    await c.up(true);
    expect([b.m.state.value, b.m.stopReason.value, b.m.targetGameId]).toEqual(['disposed', 'stolen', 'g']);
    b.m.dispose('socket');
    expect([b.m.state.value, b.m.stopReason.value, b.m.targetGameId]).toEqual(['idle', null, null]);

    // User stop keeps result on the same page, then logout (socket dispose) clears result/error/gameId.
    await c.m.analyze(1);
    c.m.dispose('user');
    expect(c.m.result.value?.gameId).toBe('g');
    c.m.dispose('socket');
    expect([c.m.state.value, c.m.stopReason.value, c.m.targetGameId, c.m.result.value, c.m.error.value]).toEqual(['idle', null, null, null, null]);
  });

  test('host.start() calling dispose() → onState("ended") on load failure preserves ENGINE_LOAD_FAILED instead of silently disposing', async () => {
    const emit = vi.fn();
    let onStateCb!: (s: string) => void;
    const realLikeHost: Host = {
      state: 'idle', leaseId: null, variant: 'multi', worker: null, WorkerCtor: class {},
      async start() {
        this.state = 'loading';
        this.leaseId = 'L-fail';
        onStateCb('loading');
        // Mirrors real EngineHost.start() catch block: dispose() transitions to 'ended' before returning { ok: false }.
        this.dispose();
        return { ok: false, code: 'ENGINE_LOAD_FAILED' };
      },
      dispose() {
        this.leaseId = null;
        if (this.state !== 'idle') { this.state = 'ended'; onStateCb('ended'); }
      },
    };
    const m = new EngineManager({
      createHost: (f) => { onStateCb = f; return realLikeHost; },
      emit,
      request: vi.fn(),
      locks: locks as any,
    });

    expect(await m.start('g')).toBe(false);
    await flush();
    expect([m.state.value, m.error.value, m.stopReason.value, locks.held]).toEqual(['idle', 'ENGINE_LOAD_FAILED', null, false]);

    // Unexpected rejection from host.start() must also release the lock and surface ENGINE_LOAD_FAILED.
    const throwingHost: Host = {
      state: 'idle', leaseId: null, variant: null, worker: null, WorkerCtor: class {},
      start: async () => { throw new Error('boom'); },
      dispose() {},
    };
    const m2 = new EngineManager({ createHost: () => throwingHost, emit, request: vi.fn(), locks: locks as any });
    expect(await m2.start('g')).toBe(false);
    await flush();
    expect([m2.state.value, m2.error.value, locks.held]).toEqual(['idle', 'ENGINE_LOAD_FAILED', false]);
  });
});
