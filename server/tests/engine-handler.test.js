'use strict';
/** #405: EngineHandler socket protocol + /engine file route. Fake sockets; temp build dir (never the real one). */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const { EventEmitter } = require('events');
const EngineHandler = require('../socket/handlers/EngineHandler');
const { LeaseManager } = require('../engine/LeaseManager');
const { createEngineFilesRouter } = require('../routes/engine-files');

const { ENGINE_OWNER_IDS } = require('../config');
const OWNERS = ['u1', 'u2', 'u9', 'bob', 'a', 'b', 'c', 'd', 'e'];
const { info } = require('./fixtures/engine/events');
const BUILD = 'abcdef012345';
let dir;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-files-'));
  fs.mkdirSync(path.join(dir, BUILD));
  for (const ext of ['js', 'wasm', 'data']) fs.writeFileSync(path.join(dir, BUILD, `rapfi-single-simd128.${ext}`), `${ext}-bytes`);
  for (const f of ['gomo.js', 'gomo.wasm', 'worker_transport.js', 'rapfi-v3.ext']) fs.writeFileSync(path.join(dir, BUILD, f), f);
  fs.writeFileSync(path.join(dir, BUILD, 'secret.txt'), 'nope');
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

let n = 0;
function fakeSocket(userId = 'u1') {
  const s = new EventEmitter();
  const serverOn = s.on.bind(s);
  s.id = `sock-${++n}`;
  s.user = { userId, displayName: userId, isGuest: false };
  s.sessionId = 'sid';
  s.connected = true;
  s.sent = [];
  s.on = serverOn;
  s.emit = (ev, data) => { s.sent.push([ev, data]); return true; };
  s.client = (ev, ...args) => EventEmitter.prototype.emit.call(s, ev, ...args); // client → server
  s.request = (p) => new Promise((r) => s.client('engine:request', p, r));
  s.last = (ev) => s.sent.filter(([e]) => e === ev).map(([, d]) => d).pop();
  EngineHandler.register(null, s);
  return s;
}
const tick = () => new Promise((r) => setImmediate(r));
const { defaultRegistry } = require('../engine/purposes');
/** #590: authorizers are per purpose; most tests want one rule for all of them. */
const authorizeAll = (fn) => { for (const name of defaultRegistry().keys()) EngineHandler.setAuthorizer(name, fn); };
const base = () => ({ boardSize: 15, winningRule: 'freestyle', walls: [], portals: [], firstMoveZones: [], moves: [{ x: 7, y: 7 }] });

let clock;
beforeEach(() => {
  EngineHandler._reset();
  for (const id of OWNERS) ENGINE_OWNER_IDS.add(id);
  clock = { t: 5_000_000 };
  EngineHandler._configure({
    enabled: true,
    buildOpts: { dir },
    serviceOpts: { stopGraceMs: 20 },
    leases: new LeaseManager({ secret: 's', now: () => clock.t, readyTimeoutMs: 1000, idleTtlMs: 5000 }),
  });
  authorizeAll(() => true);
});
afterAll(() => { EngineHandler._reset(); ENGINE_OWNER_IDS.clear(); });

describe('#645 only listed accounts ever get the engine', () => {
  test.each(['analysis', 'accuracy', 'hint', 'opponent'])('%s is refused before its authorizer runs', async (purpose) => {
    const authorizer = jest.fn(() => true);
    authorizeAll(authorizer);
    const refused = { ok: false, code: 'ENGINE_FORBIDDEN' };
    const payload = { purpose, gameId: 'g1', mode: 'time', preset: 'fast' };
    expect(await fakeSocket('another-admin').request(payload)).toEqual(refused);
    const guest = fakeSocket('u1');
    guest.user.isGuest = true;
    expect(await guest.request(payload)).toEqual(refused);
    ENGINE_OWNER_IDS.clear();
    expect(await fakeSocket('u1').request(payload)).toEqual(refused);
    expect(authorizer).not.toHaveBeenCalled();
  });
  test('taking an account off the list ends its live lease', async () => {
    const s = fakeSocket('u1');
    const { leaseId } = await s.request({ purpose: 'analysis', gameId: 'g1' });
    const lease = EngineHandler.getLeaseManager().owned(leaseId, s.id);
    expect(EngineHandler.recheck(lease)).toBe(true);
    ENGINE_OWNER_IDS.delete('u1');
    expect(EngineHandler.recheck(lease)).toBe(false);
    expect(s.last('engine:end')).toMatchObject({ leaseId });
  });
});

describe('engine:request', () => {
  test('grant: lease id, token, stable build base + file names, single variant', async () => {
    const s = fakeSocket();
    const r = await s.request({ purpose: 'analysis', gameId: 'g1' });
    expect(r).toMatchObject({ ok: true, variant: 'single', base: `/engine/p5/${BUILD}/` });
    expect(r.files).toEqual({ gomoJs: 'gomo.js', gomoWasm: 'gomo.wasm', transport: 'worker_transport.js', profile: 'rapfi-v3.ext', js: 'rapfi-single-simd128.js', wasm: 'rapfi-single-simd128.wasm', data: 'rapfi-single-simd128.data' });
    expect(EngineHandler.getLeaseManager().verifyToken(r.token).id).toBe(r.leaseId);
  });

  test.each([
    ['disabled', () => EngineHandler._configure({ enabled: false }), { purpose: 'analysis' }, 'ENGINE_DISABLED'],
    ['no authorizer', () => EngineHandler.setAuthorizer('analysis', null), { purpose: 'analysis' }, 'ENGINE_FORBIDDEN'],
    ['authorizer code', () => EngineHandler.setAuthorizer('hint', async () => 'ENGINE_HINT_FORBIDDEN'), { purpose: 'hint' }, 'ENGINE_HINT_FORBIDDEN'],
    ['authorizer false', () => EngineHandler.setAuthorizer('hint', () => false), { purpose: 'hint' }, 'ENGINE_FORBIDDEN'],
    ['unknown purpose', () => {}, { purpose: 'mine-bitcoin' }, 'ENGINE_UNKNOWN_PURPOSE'],
    ['unknown variant', () => {}, { purpose: 'analysis', variant: 'gpu' }, 'ENGINE_BAD_REQUEST'],
    ['no build', () => EngineHandler._configure({ buildOpts: { dir: path.join(dir, 'none') } }), { purpose: 'analysis' }, 'ENGINE_NO_BUILD'],
  ])('refused: %s', async (_n, setup, payload, code) => {
    setup();
    const s = fakeSocket();
    expect(await s.request(payload)).toEqual({ ok: false, code });
  });

  test('multi asked, build has no multi → downgraded to single (#408)', async () => {
    const r = await fakeSocket().request({ purpose: 'analysis', variant: 'multi' });
    expect(r).toMatchObject({ ok: true, variant: 'single', files: { wasm: 'rapfi-single-simd128.wasm' } });
  });

  test('multi asked and built → multi files; threads from engine:ready cores reach the job (#408)', async () => {
    for (const ext of ['js', 'wasm', 'data']) fs.writeFileSync(path.join(dir, BUILD, `rapfi-multi-simd128.${ext}`), `m-${ext}`);
    EngineHandler._configure({ buildOpts: { dir } });
    try {
      const s = fakeSocket();
      const r = await s.request({ purpose: 'hint', variant: 'multi' });
      expect(r).toMatchObject({ ok: true, variant: 'multi', files: { js: 'rapfi-multi-simd128.js', wasm: 'rapfi-multi-simd128.wasm', data: 'rapfi-multi-simd128.data' } });
      const single = await fakeSocket('u9').request({ purpose: 'hint' });
      expect(single.variant).toBe('single');
      s.client('engine:ready', { leaseId: r.leaseId, info: { cores: 6 } });
      EngineHandler.getService(r.leaseId).submit('hint', { state: base() });
      await tick();
      expect(s.last('engine:job').request.options.threadCount).toBe(5);
    } finally {
      for (const ext of ['js', 'wasm', 'data']) fs.rmSync(path.join(dir, BUILD, `rapfi-multi-simd128.${ext}`));
      EngineHandler._configure({ buildOpts: { dir } });
    }
  });

  test('authorizer sees user, purpose, gameId', async () => {
    const seen = [];
    EngineHandler.setAuthorizer('opponent', (a) => { seen.push([a.user.userId, a.purpose, a.gameId]); return true; });
    await fakeSocket('bob').request({ purpose: 'opponent', gameId: 42 });
    expect(seen).toEqual([['bob', 'opponent', '42']]);
  });

  test('#590: each purpose has its own authorizer, whatever the wiring order; unset purpose refused', async () => {
    EngineHandler._reset();
    EngineHandler._configure({ enabled: true, buildOpts: { dir }, leases: new LeaseManager({ secret: 's', now: () => clock.t }) });
    expect(() => EngineHandler.setAuthorizer(() => true)).toThrow(TypeError);
    EngineHandler.setAuthorizer('opponent', () => 'ENGINE_BOT_SAYS_NO');
    EngineHandler.setAuthorizer('analysis', () => true);
    expect(await fakeSocket('a').request({ purpose: 'opponent' })).toEqual({ ok: false, code: 'ENGINE_BOT_SAYS_NO' });
    expect(await fakeSocket('b').request({ purpose: 'analysis' })).toMatchObject({ ok: true });
    expect(await fakeSocket('c').request({ purpose: 'hint' })).toEqual({ ok: false, code: 'ENGINE_FORBIDDEN' });
    EngineHandler.setAuthorizer('opponent', () => true); // re-wiring one purpose leaves the other alone
    expect(await fakeSocket('d').request({ purpose: 'opponent' })).toMatchObject({ ok: true });
    expect(await fakeSocket('e').request({ purpose: 'analysis' })).toMatchObject({ ok: true });
  });

  test('rate limit: 7th request in a minute refused', async () => {
    const s = fakeSocket();
    for (let i = 0; i < 6; i++) expect((await s.request({ purpose: 'analysis' })).ok).toBe(true);
    expect(await s.request({ purpose: 'analysis' })).toEqual({ ok: false, code: 'ENGINE_RATE_LIMITED' });
  });

  test('re-request replaces: old lease gets engine:end replaced', async () => {
    const s = fakeSocket();
    const a = await s.request({ purpose: 'analysis' });
    const b = await s.request({ purpose: 'analysis' });
    expect(s.last('engine:end')).toEqual({ leaseId: a.leaseId, reason: 'replaced' });
    expect(EngineHandler.getService(a.leaseId)).toBeNull();
    expect(EngineHandler.getService(b.leaseId)).not.toBeNull();
  });

  test('F573 multi-tab lease guard: second tab gets ENGINE_LEASE_HELD unless takeover:true, and rate limit is shared per user', async () => {
    const tab1 = fakeSocket('u1');
    const tab2 = fakeSocket('u1');
    const a = await tab1.request({ purpose: 'analysis' });
    expect(a.ok).toBe(true);

    // Tab 2 cannot silently hijack Tab 1's active lease.
    expect(await tab2.request({ purpose: 'analysis' })).toEqual({ ok: false, code: 'ENGINE_LEASE_HELD' });
    expect(EngineHandler.getService(a.leaseId)).not.toBeNull();

    // Explicit takeover:true replaces Tab 1's lease and emits engine:end replaced to Tab 1.
    const b = await tab2.request({ purpose: 'analysis', takeover: true });
    expect(b.ok).toBe(true);
    expect(tab1.last('engine:end')).toEqual({ leaseId: a.leaseId, reason: 'replaced' });
    expect(EngineHandler.getService(a.leaseId)).toBeNull();
    expect(EngineHandler.getService(b.leaseId)).not.toBeNull();

    // Shared per-user rate limit (6/min across all tabs): 3 requests already used above, 3 more allowed, 7th refused.
    for (let i = 0; i < 3; i++) {
      const target = i % 2 === 0 ? tab1 : tab2;
      expect((await target.request({ purpose: 'analysis', takeover: true })).ok).toBe(true);
    }
    expect(await tab1.request({ purpose: 'analysis', takeover: true })).toEqual({ ok: false, code: 'ENGINE_RATE_LIMITED' });
  });

  test('F573 requestLimiters: active window survives disconnect/cleanupUser, expired windows are pruned', async () => {
    let now = 1_800_000_000_000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const s1 = fakeSocket('u1');
      for (let i = 0; i < 6; i++) expect((await s1.request({ purpose: 'analysis' })).ok).toBe(true);
      expect(EngineHandler._requestLimiterCount()).toBe(1);

      // Disconnecting + cleanupUser mid-window must NOT reset an active 60s rate limit.
      s1.client('disconnect');
      EngineHandler.cleanupUser('u1');
      expect(EngineHandler._requestLimiterCount()).toBe(1);
      const s1Re = fakeSocket('u1');
      expect(await s1Re.request({ purpose: 'analysis' })).toEqual({ ok: false, code: 'ENGINE_RATE_LIMITED' });

      // Ephemeral guests at t0 + 10s
      now += 10_000;
      for (let i = 0; i < 5; i++) await fakeSocket(`guest_${i}`).request({ purpose: 'analysis' });
      expect(EngineHandler._requestLimiterCount()).toBe(6);

      // Past u1's 60s window (still inside guests' window): pruning drops u1 only.
      now += 55_000;
      EngineHandler.cleanupUser('u1');
      expect(EngineHandler._requestLimiterCount()).toBe(5);
      expect((await s1Re.request({ purpose: 'analysis' })).ok).toBe(true);
      expect(EngineHandler._requestLimiterCount()).toBe(6);

      // Past guests' window: next cleanup prunes all expired entries.
      now += 65_000;
      EngineHandler.cleanupUser('u1');
      expect(EngineHandler._requestLimiterCount()).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});

async function readyLease(s, purpose = 'hint', gameId = 'g1') {
  const r = await s.request({ purpose, gameId });
  s.client('engine:ready', { leaseId: r.leaseId });
  return r.leaseId;
}

describe('job flow', () => {
  test('Accuracy keeps an active long replay after download expiry, rejects watchdog and stale totals', async () => {
    const leases = new LeaseManager({ secret: 's', now: () => clock.t });
    EngineHandler._configure({ leases });
    const s = fakeSocket();
    const r = await s.request({ purpose: 'accuracy', gameId: 'g1', mode: 'nodes', preset: 'high' });
    const { leaseId } = r;
    s.client('engine:ready', { leaseId });
    const submit = () => EngineHandler.getService(leaseId).submit('accuracy', { state: base(), mode: 'nodes', preset: 'high' });
    const done = (jobId, finalStats) => s.client('engine:done', { leaseId, jobId, coord: { x: 8, y: 8 }, finalStats });
    const timeout = { reason: 'time', timeMs: 299970, totalNodes: 12000000 };
    let previous;
    for (let i = 0; i < 40; i++) {
      const response = submit();
      await tick();
      clock.t += 60000;
      leases.sweep();
      const { jobId } = s.last('engine:job');
      if (previous) done(previous, timeout);
      const stats = { reason: 'nodes', timeMs: 60000, totalNodes: 50000000 + i };
      done(jobId, stats);
      expect(await response).toMatchObject({ ok: true, result: { stats, reached: true } });
      previous = jobId;
    }
    expect(leases.verifyToken(r.token)).toBeNull();
    const response = submit();
    await tick();
    done(s.last('engine:job').jobId, timeout);
    expect(await response).toMatchObject({ ok: false, code: 'ENGINE_TIMEOUT' });
    clock.t += leases.opts.idleTtlMs + 1;
    expect(leases.owned(leaseId, s.id)).toBeNull();
  });

  test('ready hook → job → line/done → result; jobs refused before ready', async () => {
    const hooks = [];
    const off = EngineHandler.onLeaseReady((x) => hooks.push(x.leaseId));
    const s = fakeSocket();
    const r = await s.request({ purpose: 'hint', gameId: 'g1' });
    const early = await EngineHandler.getService(r.leaseId).submit('hint', { state: base() });
    expect(early).toMatchObject({ ok: false, code: 'ENGINE_NOT_READY' });
    s.client('engine:ready', { leaseId: r.leaseId });
    expect(hooks).toEqual([r.leaseId]);
    off();
    const p = EngineHandler.getService(r.leaseId).submit('hint', { state: base() });
    await tick();
    const job = s.last('engine:job');
    expect(job.leaseId).toBe(r.leaseId);
    s.client('engine:event', { leaseId: r.leaseId, jobId: job.jobId, events: [info()] });
    s.client('engine:done', { leaseId: r.leaseId, jobId: job.jobId, coord: { x: 8, y: 8 } });
    expect(await p).toMatchObject({ ok: true, result: { move: { x: 8, y: 8 } } });
  });

  test('foreign socket cannot ready, answer or error another user\'s lease', async () => {
    const owner = fakeSocket('u1');
    const thief = fakeSocket('u2');
    const r = await owner.request({ purpose: 'hint', gameId: 'g1' });
    thief.client('engine:ready', { leaseId: r.leaseId });
    const early = await EngineHandler.getService(r.leaseId).submit('hint', { state: base() });
    expect(early.code).toBe('ENGINE_NOT_READY');
    owner.client('engine:ready', { leaseId: r.leaseId });
    const p = EngineHandler.getService(r.leaseId).submit('hint', { state: base() });
    await tick();
    const job = owner.last('engine:job');
    thief.client('engine:done', { leaseId: r.leaseId, jobId: job.jobId, coord: { x: 0, y: 0 } });
    thief.client('engine:error', { leaseId: r.leaseId, jobId: job.jobId });
    owner.client('engine:done', { leaseId: r.leaseId, jobId: job.jobId, coord: { x: 9, y: 9 } });
    expect((await p).result.move).toEqual({ x: 9, y: 9 });
    expect(thief.sent.filter(([e]) => e.startsWith('engine:job'))).toEqual([]);
  });

  test('stale job: output for a previous jobId is dropped', async () => {
    const s = fakeSocket();
    const id = await readyLease(s);
    const svc = EngineHandler.getService(id);
    const p1 = svc.submit('hint', { state: base() });
    await tick();
    const j1 = s.last('engine:job');
    s.client('engine:done', { leaseId: id, jobId: j1.jobId, coord: { x: 1, y: 1 } });
    await p1;
    const p2 = svc.submit('hint', { state: base() });
    await tick();
    const j2 = s.last('engine:job');
    s.client('engine:done', { leaseId: id, jobId: j1.jobId, coord: { x: 2, y: 2 } }); // late duplicate of job 1
    s.client('engine:done', { leaseId: id, jobId: j2.jobId, coord: { x: 3, y: 3 } });
    expect((await p2).result.move).toEqual({ x: 3, y: 3 });
  });

  test('repeated silence: 2 consecutive timeouts end the lease (slow)', async () => {
    const s = fakeSocket();
    const id = await readyLease(s, 'opponent');
    const svc = EngineHandler.getService(id);
    const opp = { state: base(), difficulty: 'easy', clockMs: 5 };
    expect((await svc.submit('opponent', opp)).code).toBe('ENGINE_TIMEOUT');
    expect(EngineHandler.getService(id)).not.toBeNull();
    expect((await svc.submit('opponent', opp)).code).toBe('ENGINE_TIMEOUT');
    expect(EngineHandler.getService(id)).toBeNull();
    expect(s.last('engine:end')).toEqual({ leaseId: id, reason: 'slow' });
  });

  test('3 oversize payloads end the lease (abuse)', async () => {
    const s = fakeSocket();
    const id = await readyLease(s);
    EngineHandler.getService(id).submit('hint', { state: base() });
    await tick();
    const job = s.last('engine:job');
    for (let i = 0; i < 3; i++) s.client('engine:event', { leaseId: id, jobId: job.jobId, events: new Array(257).fill('x') });
    expect(s.last('engine:end')).toEqual({ leaseId: id, reason: 'abuse' });
  });

  test('rate: 30 event batches then done → move still delivered (done is not rate-limited)', async () => {
    const s = fakeSocket();
    const id = await readyLease(s);
    const p = EngineHandler.getService(id).submit('hint', { state: base() });
    await tick();
    const job = s.last('engine:job');
    for (let i = 0; i < 30; i++) s.client('engine:event', { leaseId: id, jobId: job.jobId, events: [info()] });
    s.client('engine:done', { leaseId: id, jobId: job.jobId, coord: { x: 5, y: 5 } });
    expect(await p).toMatchObject({ ok: true, result: { move: { x: 5, y: 5 } } });
  });

  test('rate exceeded → the job fails explicitly (no silently dropped batch), lease survives one strike', async () => {
    const s = fakeSocket();
    const id = await readyLease(s);
    const p = EngineHandler.getService(id).submit('hint', { state: base() });
    await tick();
    const job = s.last('engine:job');
    for (let i = 0; i < 31; i++) s.client('engine:event', { leaseId: id, jobId: job.jobId, events: [info()] });
    s.client('engine:done', { leaseId: id, jobId: job.jobId, coord: { x: 5, y: 5 } });
    expect(await p).toMatchObject({ ok: false, code: 'ENGINE_ERROR' });
    expect(EngineHandler.getService(id)).not.toBeNull();
  });

  test('oversize batch → job ends with an error, never a partial result', async () => {
    const s = fakeSocket();
    const id = await readyLease(s, 'analysis');
    const p = EngineHandler.getService(id).submit('analysis', { state: base() });
    await tick();
    const job = s.last('engine:job');
    s.client('engine:event', { leaseId: id, jobId: job.jobId, events: [info()] });
    s.client('engine:event', { leaseId: id, jobId: job.jobId, events: ['x'.repeat(2000)] });
    s.client('engine:done', { leaseId: id, jobId: job.jobId, coord: { x: 1, y: 1 } });
    expect(await p).toMatchObject({ ok: false, code: 'ENGINE_ERROR' });
  });

  test('load error before ready ends the lease', async () => {
    const s = fakeSocket();
    const r = await s.request({ purpose: 'hint' });
    s.client('engine:error', { leaseId: r.leaseId, code: 'ENGINE_LOAD_FAILED' });
    expect(s.last('engine:end')).toEqual({ leaseId: r.leaseId, reason: 'client_error' });
  });
});

describe('lease end', () => {
  test('game over revokes only that game\'s leases, sends engine:end, refuses the token', async () => {
    const a = fakeSocket('u1'); const b = fakeSocket('u2');
    const ra = await a.request({ purpose: 'hint', gameId: 'g1' });
    const rb = await b.request({ purpose: 'hint', gameId: 'g2' });
    expect(EngineHandler.revokeForGame('g1')).toBe(1);
    expect(a.last('engine:end')).toEqual({ leaseId: ra.leaseId, reason: 'game_over' });
    expect(b.last('engine:end')).toBeUndefined();
    expect(EngineHandler.getLeaseManager().verifyToken(ra.token)).toBeNull();
    expect(EngineHandler.getLeaseManager().verifyToken(rb.token)).not.toBeNull();
  });

  test('#587 engine:release: owner ends its lease now; foreign socket, bad payload and stale id are ignored', async () => {
    const a = fakeSocket('u1'); const thief = fakeSocket('u2');
    const ra = await a.request({ purpose: 'hint', gameId: 'g1' });
    thief.client('engine:release', { leaseId: ra.leaseId });
    a.client('engine:release', undefined);
    a.client('engine:release', { leaseId: 42 });
    expect(a.last('engine:end')).toBeUndefined();
    expect(EngineHandler.getLeaseManager().verifyToken(ra.token)).not.toBeNull();
    a.client('engine:release', { leaseId: ra.leaseId });
    expect(a.last('engine:end')).toEqual({ leaseId: ra.leaseId, reason: 'released' });
    expect(EngineHandler.getLeaseManager().verifyToken(ra.token)).toBeNull();
    a.client('engine:release', { leaseId: ra.leaseId }); // again: nothing happens
    expect(a.sent.filter(([e]) => e === 'engine:end')).toHaveLength(1);
    const rb = await a.request({ purpose: 'hint', gameId: 'g1' }); // the slot is free again
    expect(rb.ok).toBe(true);
  });

  test('disconnect revokes the socket\'s leases (no grace); in-flight job resolves, not hangs', async () => {
    const s = fakeSocket();
    const id = await readyLease(s);
    const p = EngineHandler.getService(id).submit('hint', { state: base() });
    await tick();
    s.connected = false;
    s.client('disconnect', 'transport close');
    expect(EngineHandler.getService(id)).toBeNull();
    expect(s.last('engine:end')).toBeUndefined(); // nothing sent to a closed socket
    const r = await p;
    expect(r).toMatchObject({ ok: false, code: 'ENGINE_ERROR' });
  });

  test('game over mid-opponent-job → fallback move at once (game never stalls)', async () => {
    const s = fakeSocket();
    const id = await readyLease(s, 'opponent', 'g9');
    const t0 = Date.now();
    const p = EngineHandler.getService(id).playOpponent({ state: base(), difficulty: 'hard' }, () => ({}));
    await tick();
    EngineHandler.revokeForGame('g9');
    const r = await p;
    expect(r).toMatchObject({ ok: true, source: 'fallback' });
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  test('never-ready lease is swept after the ready timeout', async () => {
    const s = fakeSocket();
    const r = await s.request({ purpose: 'hint' });
    clock.t += 1001;
    EngineHandler.getLeaseManager().sweep();
    expect(s.last('engine:end')).toEqual({ leaseId: r.leaseId, reason: 'ready_timeout' });
  });
});

describe('GET /engine/p5/<build>/<file>', () => {
  let server; let url;
  beforeAll(async () => {
    for (const ext of ['js', 'wasm', 'data']) fs.writeFileSync(path.join(dir, BUILD, 'rapfi-multi-simd128.' + ext), 'multi');
    const app = express();
    app.use('/engine', createEngineFilesRouter({ getLeaseManager: EngineHandler.getLeaseManager, dir }));
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${server.address().port}/engine/p5`;
  });
  afterAll(() => new Promise((r) => server.close(r)));
  const get = (p, token) => fetch(url + p, { headers: token ? { 'X-Engine-Token': token, Cookie: 'gvn_session=sid' } : {} });

  test('P5 rechecks a real Accuracy grant for downloads, ready and session loss', async () => {
    const access = require('../v2/engine-access');
    const database = require('../db/database');
    const session = jest.spyOn(require('../managers/SessionManager'), 'getValidSession').mockReturnValue({ userId: 'u1', isGuest: false });
    const account = jest.spyOn(database, 'getUserById').mockReturnValue({ role: 'member' });
    jest.spyOn(database, 'getGameById').mockReturnValue({ board_size: 15, winning_rule: 'standard', ended_at: 'today', moves: '[{"x":7,"y":7}]' });
    const stop = access.wire(new EventEmitter());
    try {
      const s = fakeSocket();
      const ask = () => s.request({ purpose: 'accuracy', gameId: 'other', preset: 'high', mode: 'nodes' });
      expect(await fakeSocket('member').request({ purpose: 'accuracy', gameId: 'other', preset: 'high', mode: 'nodes' })).toMatchObject({ ok: false });
      const r = await ask();
      expect(r.ok).toBe(true);
      expect((await get('/' + BUILD + '/gomo.js', r.token)).status).toBe(200);
      account.mockReturnValue({ role: 'member', locked_at: 'today' });
      expect((await get('/' + BUILD + '/gomo.js', r.token)).status).toBe(403);
      expect(EngineHandler.getService(r.leaseId)).toBeNull();
      account.mockReturnValue({ role: 'moderator' });
      const next = await ask();
      expect(next.ok).toBe(true);
      session.mockReturnValue(null);
      s.client('engine:ready', { leaseId: next.leaseId });
      expect(EngineHandler.getService(next.leaseId)).toBeNull();
      expect((await ask()).ok).toBe(false);
    } finally { stop(); jest.restoreAllMocks(); }
  });

  test('a multi grant cannot download the single build', async () => {
    const r = await fakeSocket().request({ purpose: 'analysis', variant: 'multi' });
    expect(r.variant).toBe('multi');
    expect((await get('/' + BUILD + '/rapfi-single-simd128.js', r.token)).status).toBe(403);
    expect((await get('/' + BUILD + '/rapfi-multi-simd128.js', r.token)).status).toBe(200);
  });

  test('HEAD and range requests need the granting cookie, live policy and issued variant', async () => {
    const r = await fakeSocket().request({ purpose: 'analysis' });
    const path = url + '/' + BUILD + '/gomo.js';
    const headers = { 'X-Engine-Token': r.token };
    expect((await fetch(path, { method: 'HEAD', headers })).status).toBe(403);
    expect((await fetch(path, { headers: { ...headers, Cookie: 'gvn_session=other', Range: 'bytes=0-2' } })).status).toBe(403);
    expect((await fetch(path, { headers: { ...headers, Cookie: 'gvn_session=sid', Range: 'bytes=0-2' } })).status).toBe(206);
    EngineHandler.setAuthorizer('analysis', () => false);
    expect((await fetch(path, { method: 'HEAD', headers: { ...headers, Cookie: 'gvn_session=sid' } })).status).toBe(403);
    expect(EngineHandler.getLeaseManager().get(r.leaseId)).toBeNull();
  });

  test('valid token → file, wasm type, private no-store', async () => {
    const r = await fakeSocket().request({ purpose: 'hint' });
    const res = await get(`/${BUILD}/rapfi-single-simd128.wasm`, r.token);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/wasm');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.text()).toBe('wasm-bytes');
  });

  test.each(['gomo.js', 'gomo.wasm', 'worker_transport.js', 'rapfi-v3.ext'])('%s needs a live lease', async (file) => {
    const r = await fakeSocket().request({ purpose: 'analysis' });
    const url = '/' + BUILD + '/' + file;
    expect((await get(url)).status).toBe(403);
    expect(await (await get(url, r.token)).text()).toBe(file);
    EngineHandler.revokeLease(r.leaseId);
    expect((await get(url, r.token)).status).toBe(403);
  });

  test('no / bad / revoked token → 403 no-store', async () => {
    const r = await fakeSocket().request({ purpose: 'hint' });
    for (const tok of [null, 'garbage']) {
      const res = await get(`/${BUILD}/rapfi-single-simd128.js`, tok);
      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    EngineHandler.revokeLease(r.leaseId);
    expect((await get(`/${BUILD}/rapfi-single-simd128.js`, r.token)).status).toBe(403);
  });

  test('token in the query string is not accepted', async () => {
    const r = await fakeSocket().request({ purpose: 'hint' });
    const res = await fetch(`${url}/${BUILD}/rapfi-single-simd128.js?t=${encodeURIComponent(r.token)}`);
    expect(res.status).toBe(403);
  });

  test.each([
    [`/${BUILD}/secret.txt`], [`/${BUILD}/rapfi-unknown-simd128.wasm`], ['/000000000000/rapfi-single-simd128.js'],
    [`/${BUILD}/..%2Fsecret.txt`], ['/../package.json'],
  ])('unknown build/file %s → 404 even with a valid token', async (p) => {
    const r = await fakeSocket().request({ purpose: 'hint' });
    const res = await get(p, r.token);
    expect(res.status).toBe(404);
  });
});
