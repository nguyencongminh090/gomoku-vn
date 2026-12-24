import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { User } from '../src/types';
import { answerConfirm, mountConfirmHost } from './confirm-host';

const h = vi.hoisted(() => {
  const boards: Array<{
    el: Element;
    opts: any;
    states: any[];
    resize: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }> = [];
  const hosts: Array<{
    state: string;
    leaseId: string | null;
    variant: string | null;
    worker: unknown;
    WorkerCtor: unknown;
    disposed: number;
    args: any;
    onState: (s: string) => void;
    settle: (r: { ok: boolean; code?: string; leaseId?: string }) => void;
    start(o: any): Promise<{ ok: boolean; code?: string; leaseId?: string }>;
    dispose(): void;
  }> = [];
  let storedUser: User | null = null;
  let ackHandler: (ev: string, data: any) => Promise<any> | any = async () => ({
    ok: true, ply: 2, variant: 'multi', threads: 4,
    best: { line: [{ x: 7, y: 7 }, { x: 8, y: 8 }], depth: 12, winrateBlack: 0.62, mateIn: null },
    stats: { nps: 150000, totalNodes: 200000, timeMs: 1200 },
  });
  let startResponse: { ok: boolean; code?: string; leaseId?: string } | null = { ok: true, leaseId: 'L1' };

  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const c = {
      socket: null as any,
      emit: vi.fn(),
      acks: [] as Array<{ ev: string; data: any }>,
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
      emitAck(ev: string, data: any, _ms: number, cb: (e: Error | null, r?: any) => void) {
        c.acks.push({ ev, data });
        Promise.resolve(ackHandler(ev, data)).then((r) => cb(null, r), (e) => cb(e));
      },
      enter: vi.fn(), detach: vi.fn(), destroy: vi.fn(), bindStatusBanner() {}, _reportPresence: vi.fn(),
    };
    c.socket = { on: c.on, auth: {}, connected: true, emit: vi.fn() };
    return c;
  };
  let client = makeClient();

  class FakeBoard {
    opts: any;
    states: any[] = [];
    resize = vi.fn();
    destroy = vi.fn();
    boardSize: number;
    constructor(el: Element, opts: any) {
      this.opts = opts;
      this.boardSize = opts.boardSize || 15;
      boards.push({ el, opts, states: this.states, resize: this.resize, destroy: this.destroy });
    }
    setState(s: any) { this.states.push(s); }
  }

  class FakeEngineHost {
    state = 'idle';
    leaseId: string | null = null;
    variant: string | null = 'multi';
    worker: unknown = { fake: true };
    WorkerCtor: unknown = class {};
    disposed = 0;
    args: any = null;
    onState: (s: string) => void;
    settle!: (r: { ok: boolean; code?: string; leaseId?: string }) => void;
    constructor(_sock: unknown, opts: { onState: (s: string) => void }) {
      this.onState = opts.onState;
      hosts.push(this);
    }
    start(o: any) {
      this.args = o;
      this.state = 'loading';
      if (startResponse) {
        const res = startResponse;
        return new Promise<{ ok: boolean; code?: string; leaseId?: string }>((resolve) => {
          this.settle = (r) => {
            if (r.ok) { this.leaseId = r.leaseId ?? 'L1'; this.state = 'ready'; }
            resolve(r);
          };
          queueMicrotask(() => this.settle(res));
        });
      }
      return new Promise<{ ok: boolean; code?: string; leaseId?: string }>((resolve) => {
        this.settle = (r) => {
          if (r.ok) { this.leaseId = r.leaseId ?? 'L1'; this.state = 'ready'; }
          resolve(r);
        };
      });
    }
    dispose() {
      this.disposed++;
      this.leaseId = null;
      this.state = 'ended';
    }
  }

  return {
    boards,
    hosts,
    FakeBoard,
    FakeEngineHost,
    get client() { return client; },
    setStoredUser(u: User | null) { storedUser = u; },
    getStoredUser() { return storedUser; },
    setAckHandler(fn: (ev: string, data: any) => Promise<any> | any) { ackHandler = fn; },
    setStartResponse(r: { ok: boolean; code?: string; leaseId?: string } | null) { startResponse = r; },
    shared() { client = makeClient(); return client; },
  };
});

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    BoardRenderer: h.FakeBoard,
    GvnSession: {
      getUser: () => h.getStoredUser(),
      setUser: (u: User) => h.setStoredUser(u),
      clearUser: () => h.setStoredUser(null),
      hasBelievedSession: () => !!h.getStoredUser(),
      logout: async () => true,
    },
    SocketClient: { shared: () => h.shared() },
  };
});

vi.mock('@shared/js/engine/engine-host.js', () => ({
  EngineHost: h.FakeEngineHost,
}));

const { setLang } = await import('../src/i18n');
const { navigate } = await import('../src/router');
const { connect, disconnect, me } = await import('../src/socket');
const { engine } = await import('../src/engine');
const { default: Replay } = await import('../src/pages/replay');
const { EnginePanel } = await import('../src/engine-panel');

const T0 = Date.parse('2026-11-20T20:00:00Z');
const XS = [3, 3, 4, 4, 5, 5, 6, 6, 7];
const MOVES = XS.map((x, i) => ({
  x,
  y: i % 2 ? 8 : 7,
  color: (i % 2 ? 'WHITE' : 'BLACK') as 'BLACK' | 'WHITE',
  timestamp: T0 + 1000 + i * 4000 + (i >= 4 ? 61000 : 0),
}));

const makeGame = (over: Record<string, unknown> = {}) => ({
  id: 'g1',
  board_size: 15,
  moves: MOVES,
  replayId: 'history',
  walls: [],
  portals: [],
  rule_wall: 0,
  rule_portal: 0,
  winning_rule: 'freestyle',
  black_player_name: 'Lan <b>Anh</b>',
  white_player_name: 'Minh',
  winner: 'BLACK',
  winner_name: 'Lan <b>Anh</b>',
  reason: 'win',
  started_at: '2026-11-20T20:00:00Z',
  ended_at: '2026-11-20T20:01:40Z',
  seats: {
    black: { username: 'lan_anh', avatarUrl: '/api/profile/avatar/u1.webp?v=3', rating: 1535 },
    white: null,
  },
  ...over,
});

const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 5));
};

const key = (k: string, target: EventTarget = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

function mockFetch(routes: Record<string, { status?: number; body?: unknown } | ((url: string, init?: RequestInit) => Promise<Response> | Response)>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: RequestInit) => {
    const url = String(input);
    for (const [prefix, handler] of Object.entries(routes)) {
      if (url.startsWith(prefix)) {
        if (typeof handler === 'function') return handler(url, init);
        const status = handler.status ?? 200;
        return new Response(JSON.stringify(handler.body ?? {}), { status, headers: { 'Content-Type': 'application/json' } });
      }
    }
    return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  });
}

beforeEach(async () => {
  h.boards.length = 0;
  h.hosts.length = 0;
  h.setStartResponse({ ok: true, leaseId: 'L1' });
  h.setAckHandler(async (_ev, data) => ({
    ok: true,
    ply: data.ply ?? 8,
    variant: 'multi',
    threads: 4,
    best: { line: [{ x: 7, y: 7 }, { x: 8, y: 8 }], depth: 14, winrateBlack: 0.68, mateIn: null },
    stats: { nps: 180000, totalNodes: 200000, timeMs: 1100 },
  }));
  localStorage.clear();
  document.body.innerHTML = '<div id="app"></div>';
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  mountConfirmHost();
  disconnect();
  engine.dispose('route');
  h.setStoredUser(null);
  me.value = null;
  await setLang('en');
});

afterEach(async () => {
  vi.useRealTimers();
  render(null, document.getElementById('app')!);
  await flush(2);
  disconnect();
  engine.dispose('route');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mountReplay(path = '/replay/g1', games: Record<string, unknown> = { '/api/games/g1': { body: { game: makeGame() } } }) {
  mockFetch(games as any);
  navigate(path, { replace: true });
  render(<Replay />, document.getElementById('app')!);
  await flush();
}

describe('v2 Replay page (F594)', () => {
  test('#630: seat uses global frame and retains the current rule rank tooltip', async () => {
    const seat = (rank: number | null, provisional: boolean) => ({ username: 'lan_anh', avatarUrl: null, rating: 1535, rank, provisional, frameTier: provisional || !rank ? undefined : 1 });
    const frameOf = async (rank: number | null, provisional: boolean) => {
      render(null, document.getElementById('app')!);
      await mountReplay('/replay/g1', { '/api/games/g1': { body: { game: makeGame({ seats: { black: seat(rank, provisional), white: null } }) } } });
      const av = document.querySelector('#replay-black .pav')!;
      return { cls: av.className, title: av.parentElement!.getAttribute('title') };
    };
    const settled = await frameOf(2, false);
    expect(settled.cls).toContain('rk-frame--1');
    expect(settled.title).toContain('2');
    expect((await frameOf(2, true)).cls).not.toContain('rk-frame');
    expect((await frameOf(null, false)).cls).not.toContain('rk-frame');
  });

  test('renders XSS-safe players, member avatar/link/rating, meta chips, think times, and mounts BoardRenderer imperatively', async () => {
    await mountReplay();

    const black = document.getElementById('replay-black')!;
    expect(black.querySelector('.rp-name')!.textContent).toBe('Lan <b>Anh</b>');
    expect(black.querySelector('b')).toBeNull();
    expect(black.querySelector('a.rp-name')!.getAttribute('href')).toBe('/u/lan_anh');
    expect(black.querySelector('.pav--rp img')!.getAttribute('src')).toBe('/api/profile/avatar/u1.webp?v=3');
    expect(black.querySelector('.rp-rating')!.textContent).toBe('1535');
    expect(black.querySelector('.rp-win')).not.toBeNull();

    const white = document.getElementById('replay-white')!;
    expect(white.querySelector('.pav')).toBeNull();
    expect(white.querySelector('.rp-win')).toBeNull();

    const chips = [...document.querySelectorAll('#replay-meta .rp-chip')].map((el) => el.textContent);
    expect(chips).toEqual(expect.arrayContaining(['15×15', 'Basic', 'Freestyle', '9 moves', '1:40']));

    const rows = document.querySelectorAll('#rp-moves .rp-row');
    expect(rows).toHaveLength(5);
    const times = [...document.querySelectorAll('#rp-moves .rp-mv__t')].map((el) => el.textContent);
    expect(times).toEqual(['—', '4s', '4s', '4s', '1:05', '4s', '4s', '4s', '4s']);

    // Imperative board mount: no stones rendered in Preact JSX, BoardRenderer received state updates.
    expect(h.boards).toHaveLength(1);
    expect(h.boards[0]!.el.id).toBe('replay-canvas');
    expect(h.boards[0]!.states.length).toBeGreaterThan(0);
    expect(h.boards[0]!.states.at(-1).boardSize).toBe(15);

    // Unmount calls destroy().
    render(null, document.getElementById('app')!);
    await flush(2);
    expect(h.boards[0]!.destroy).toHaveBeenCalledTimes(1);
  });

  test('deep link ?move=N, navigation buttons, slider, strip, keyboard shortcuts, and URL sync', async () => {
    await mountReplay('/replay/g1?move=3');
    expect(document.getElementById('move-counter')!.textContent).toBe('3/ 9');
    expect(h.boards[0]!.states.at(-1).lastMove).toEqual({ x: 4, y: 7 });

    document.getElementById('btn-next')!.click();
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('4/ 9');
    expect(new URLSearchParams(window.location.search).get('move')).toBe('4');

    key('ArrowLeft');
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('3/ 9');

    key('End');
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('9/ 9');

    key('Home');
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('0/ 9');
    expect(new URLSearchParams(window.location.search).get('move')).toBeNull();

    // Slider jump
    const slider = document.getElementById('rp-slider') as HTMLInputElement;
    slider.value = '6';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('6/ 9');

    // Strip click
    (document.querySelectorAll('#rp-strip .rp-chipmv')[1] as HTMLButtonElement).click();
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('2/ 9');
  });

  test('analysis mode adds variations, draws branch ticks, and deletes only variation branches', async () => {
    await mountReplay('/replay/g1?move=2');
    const delBtn = document.getElementById('btn-delete-branch') as HTMLButtonElement;
    expect(delBtn.disabled).toBe(true);

    // Toggle analysis via keyboard 'a'
    key('a');
    await flush(2);
    expect(document.getElementById('btn-analysis')!.getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('gvn_replay_analysis')).toBe('1');
    expect(h.boards[0]!.states.at(-1).interactive).toBe(true);

    // Click an empty cell on the board (via BoardRenderer onCellClick callback)
    h.boards[0]!.opts.onCellClick(10, 10);
    await flush(2);
    expect(document.getElementById('move-counter')!.textContent).toBe('3/ 9');
    expect(document.querySelectorAll('#rp-moves .rp-var')).toHaveLength(1);
    expect(document.querySelectorAll('#rp-ticks i')).toHaveLength(1);
    expect(delBtn.disabled).toBe(false);

    // Delete variation branch
    delBtn.click();
    await answerConfirm(flush);
    expect(document.querySelectorAll('#rp-moves .rp-var')).toHaveLength(0);
    expect(document.getElementById('move-counter')!.textContent).toBe('2/ 9');
    expect(delBtn.disabled).toBe(true);
  });

  test('speed persistence, autoplay and share link', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await mountReplay('/replay/g1?move=2');

    // Change speed to 2x (300 ms)
    (document.querySelector('#rp-speed [data-speed="300"]') as HTMLButtonElement).click();
    await flush(2);
    expect(localStorage.getItem('gvn_replay_speed')).toBe('300');

    // Share link copies canonical URL with move=2
    document.getElementById('rp-share')!.click();
    await flush(2);
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/replay/g1?move=2`);
    expect(document.getElementById('rp-toast')!.hidden).toBe(false);

    // Autoplay advances with fake timers
    vi.useFakeTimers();
    document.getElementById('btn-play')!.click();
    await Promise.resolve();
    expect(document.getElementById('btn-play')!.getAttribute('aria-pressed')).toBe('true');
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    expect(document.getElementById('move-counter')!.textContent).toBe('3/ 9');
    document.getElementById('btn-play')!.click();
    await Promise.resolve();
    expect(document.getElementById('btn-play')!.getAttribute('aria-pressed')).toBe('false');
    vi.useRealTimers();
  });

  test('cheat report form submits for members on casual games, hidden for guests and tournament replays', async () => {
    const postSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const user: User = { userId: 'u1', displayName: 'Alice', isGuest: false };
    h.setStoredUser(user);
    me.value = user;

    await mountReplay('/replay/g1', {
      '/api/games/g1/report': postSpy,
      '/api/games/g1': { body: { game: makeGame() } },
    });

    const reportBox = document.getElementById('replay-report')!;
    expect(reportBox.hidden).toBe(false);
    document.getElementById('rr-open')!.click();
    await flush(2);
    const reason = document.getElementById('rr-reason') as HTMLInputElement;
    reason.value = 'Suspicious moves';
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('rr-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush(4);
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById('rr-msg')!.hidden).toBe(false);

    // Tournament replay hides the cheat report; no replay has an engine panel or export (v1 has neither)
    render(null, document.getElementById('app')!);
    await mountReplay('/replay/tg1?source=tournament', {
      '/api/tournament-games/tg1': { body: { game: makeGame({ id: 'tg1', tournament_id: 42 }) } },
    });
    expect(document.getElementById('replay-report')!.hidden).toBe(true);
    expect(document.querySelector('[data-testid=engine]')).toBeNull();
    expect(document.getElementById('rp-export')).toBeNull();
  });

  test('load error shows alert and hides board controls', async () => {
    await mountReplay('/replay/missing1', {
      '/api/games/missing1': { status: 404, body: { code: 'NOT_FOUND', error: 'Game not found' } },
    });
    expect(document.getElementById('view-replay')!.classList.contains('rp--error')).toBe(true);
    expect(document.getElementById('rp-error')!.hidden).toBe(false);
  });

  test('engine panel (room, lab) sends the ply and handles denial; engine.ts disposes it on game switch and route leave', async () => {
    const user: User = { userId: 'u1', displayName: 'Alice', isGuest: false };
    h.setStoredUser(user);
    me.value = user;
    connect();

    const panel = async (gameId: string) => {
      render(<EnginePanel gameId={gameId} boardSize={15} ply={5} />, document.getElementById('app')!);
      await flush(3);
    };
    navigate('/replay/g1?move=5');
    await panel('g1');

    // Run engine at ply 5
    (document.querySelector('[data-testid=engine-run]') as HTMLButtonElement).click();
    await flush(8);
    expect(h.hosts).toHaveLength(1);
    expect(h.hosts[0]!.args).toMatchObject({ purpose: 'analysis', gameId: 'g1' });
    expect(h.client.acks.at(-1)).toMatchObject({ ev: 'v2:analyze', data: { leaseId: 'L1', gameId: 'g1', ply: 5 } });
    const resEl = document.querySelector('[data-testid=engine-result]')!;
    expect(resEl.getAttribute('data-ply')).toBe('5');
    expect(resEl.textContent).toContain('H8');
    expect(resEl.textContent).toContain('68%');

    h.setAckHandler(async () => ({
      ok: true, ply: 5, variant: 'multi', threads: 4, stats: null,
      best: { line: [{ x: 7, y: 7 }], depth: 12, winrateBlack: 1, mateIn: null, mateUnknown: '+M*' },
    }));
    (document.querySelector('[data-testid=engine-run]') as HTMLButtonElement).click();
    await flush(8);
    expect(document.querySelector('[data-testid=engine-result]')?.textContent).toContain('+M*');

    // Another move of the same game does NOT dispose the engine.
    navigate('/replay/g1?move=6', { replace: true });
    await flush(3);
    expect(engine.state.value).toBe('ready');
    expect(h.hosts[0]!.disposed).toBe(0);

    // Navigating to a different replay ID cancels/resets engine & stale results
    let resolveInFlight!: (v: any) => void;
    h.setAckHandler(() => new Promise((r) => { resolveInFlight = r; }));
    (document.querySelector('[data-testid=engine-run]') as HTMLButtonElement).click();
    await flush(3);
    expect(engine.state.value).toBe('searching');

    navigate('/replay/g2');
    await panel('g2');
    expect(h.hosts[0]!.disposed).toBe(1);
    expect(engine.result.value).toBeNull();
    expect(document.querySelector('[data-testid=engine-result]')).toBeNull();

    // Late answer from g1 must be ignored
    resolveInFlight({ ok: true, ply: 6, variant: 'multi', threads: 4, best: { line: [{ x: 1, y: 1 }], depth: 10, winrateBlack: 0.5, mateIn: null }, stats: null });
    await flush(4);
    expect(engine.result.value).toBeNull();
    expect(document.querySelector('[data-testid=engine-result]')).toBeNull();

    // ENGINE_IN_LIVE_GAME denial surfaces cleanly without holding active engine
    h.setStartResponse({ ok: false, code: 'ENGINE_IN_LIVE_GAME' });
    (document.querySelector('[data-testid=engine-run]') as HTMLButtonElement).click();
    await flush(6);
    expect(engine.state.value).toBe('idle');
    expect(document.querySelector('[data-testid=engine]')!.textContent).toContain('ENGINE_IN_LIVE_GAME');

    // Route leave disposes an active engine cleanly
    h.setStartResponse({ ok: true, leaseId: 'L2' });
    h.setAckHandler(async () => ({ ok: true, ply: 0, variant: 'multi', threads: 4, best: null, stats: null }));
    (document.querySelector('[data-testid=engine-run]') as HTMLButtonElement).click();
    await flush(6);
    expect(engine.state.value).toBe('ready');
    navigate('/rankings');
    await flush(4);
    expect(h.hosts.at(-1)!.disposed).toBe(1);
    expect(engine.active).toBe(false);
  });
});

test.each([null, '', 'unknown', 'renju', 'freestyle', 'standard', 'caro'])(
  'Accuracy availability for recorded rule %s', async winning_rule => {
    const user = { userId: 'viewer', displayName: 'Viewer', isGuest: false, accuracyEnabled: true };
    h.setStoredUser(user);
    me.value = user;
    connect();
    await mountReplay('/replay/g1', { '/api/games/g1': { body: { game: makeGame({ winning_rule }) } } });
    expect(h.boards.length).toBeGreaterThan(0);
    expect(!!document.querySelector('.rp-accuracy')).toBe(['freestyle', 'standard', 'caro'].includes(winning_rule ?? ''));
  });

test.each(['time', 'nodes'])('Accuracy sends each %s preset and leaves gaps for missing estimates', async mode => {
  const user = { userId: 'viewer', displayName: 'Viewer', isGuest: false, accuracyEnabled: true };
  h.setStoredUser(user);
  me.value = user;
  connect();
  await mountReplay();
  const panel = document.querySelector('.rp-accuracy')!;
  const selects = panel.querySelectorAll('select');
  const select = (el: HTMLSelectElement, value: string) => {
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  select(selects[0]!, mode);
  await flush();
  for (const preset of ['fast', 'medium', 'high']) {
    select(selects[1]!, preset);
    await flush();
    let ply = 0;
    h.setAckHandler(() => ({
      ok: true, replayId: 'history', total: MOVES.length, winrateBlack: ply === 1 ? null : 0.5, ply: ply++,
      reached: false, build: 'version', variant: 'single',
      stats: ply === 1 ? { reason: 'mate', timeMs: 1, totalNodes: 50 } : null,
    }));
    panel.querySelector('button')!.click();
    await flush();
    expect(h.hosts.at(-1)?.args).toMatchObject({ purpose: 'accuracy', mode, preset });
    expect(panel.querySelectorAll('circle')).toHaveLength(MOVES.length - 1);
    expect(panel.querySelectorAll('line')).toHaveLength(MOVES.length - 3);
    const text = panel.querySelector('.accuracy-result')?.textContent;
    expect(text).toContain('version (single)');
    expect(text).toMatch(/(Stopped early|Dừng sớm) · 1\//);
    expect(text).toContain(' · ' + (MOVES.length - 1) + '/' + MOVES.length);
  }
});

test('Accuracy preserves the last complete graph on failure, cancel and account changes', async () => {
  const user = { userId: 'viewer', displayName: 'Viewer', isGuest: false, accuracyEnabled: true };
  h.setStoredUser(user);
  me.value = user;
  connect();
  await mountReplay();
  let ply = 0;
  h.setAckHandler((event, data) => {
    expect(event).toBe('v2:accuracy');
    expect(data).toEqual({ gameId: 'g1', leaseId: 'L1' });
    return { ok: true, replayId: 'history', total: MOVES.length, ply: ply++, winrateBlack: 0.65, reached: true, build: 'version' };
  });
  const button = () => document.querySelector<HTMLButtonElement>('.rp-accuracy button')!;
  const graph = () => document.querySelectorAll('.rp-accuracy circle').length;
  button().click();
  await flush();
  expect(h.hosts[0]?.args).toMatchObject({ purpose: 'accuracy', mode: 'time', preset: 'fast' });
  expect(graph()).toBe(MOVES.length);
  h.setAckHandler(() => ({ ok: false, code: 'ENGINE_TIMEOUT' }));
  button().click();
  await flush();
  expect(graph()).toBe(MOVES.length);
  expect(document.querySelector('.rp-accuracy')?.textContent).toContain('ENGINE_TIMEOUT');
  h.setStartResponse(null);
  button().click();
  await flush();
  button().click();
  h.hosts.at(-1)!.settle({ ok: true });
  await flush();
  expect(graph()).toBe(MOVES.length);
  me.value = { ...user, userId: 'other' };
  await flush();
  expect(graph()).toBe(0);
  me.value = null;
  await flush();
  expect(document.querySelector('.rp-accuracy')).toBeNull();
  me.value = user;
  await flush();
  expect(graph()).toBe(MOVES.length);
});

test('Accuracy shows assessed coverage, outward bounds and separate graphs with shared gaps', async () => {
  const user = { userId: 'viewer', displayName: 'Viewer', isGuest: false, accuracyEnabled: true };
  h.setStoredUser(user);
  me.value = user;
  connect();
  await mountReplay();
  const panel = document.querySelector('.rp-accuracy')!;
  let ply = 0;
  h.setAckHandler(() => {
    const i = ply++;
    const color = MOVES[i]!.color;
    return { ok: true, replayId: 'history', total: MOVES.length, ply: i, winrateBlack: i === 2 ? .7 : .5,
      build: 'test', variant: 'single', reached: true,
      evidence: { color, actor: i < 2 ? null : color, choices: 225 - i, rule: 'freestyle', terminal: i === 8 ? 1 : null },
      stats: { reason: i === 5 ? 'external' : 'time', totalNodes: 120, timeMs: 5100 } };
  });
  panel.querySelector('button')!.click();
  await flush();
  const graphs = panel.querySelectorAll('svg');
  expect(graphs).toHaveLength(2);
  expect(graphs[0]!.querySelectorAll('circle')).toHaveLength(8);
  expect(graphs[1]!.querySelectorAll('circle')).toHaveLength(7);
  expect(graphs[1]!.querySelectorAll('line')).toHaveLength(5);
  expect(panel.textContent).toContain('accuracy-v2');
  // #645: only the owner's browser gets the engine, so there is no source offer to show.
  expect(panel.querySelector('a')).toBeNull();
  expect(panel.textContent).toMatch(/Unknown player · 2|Không rõ người đi · 2/);
  expect(panel.querySelector('.accuracy-player')?.textContent).toMatch(/93.3%.*3\/4.*70.0%–95.0%/);
  expect(panel.querySelectorAll('tbody tr')[4]?.textContent).toMatch(/External stop|Dừng từ bên ngoài/);
  expect(panel.querySelectorAll('tbody tr')[8]?.textContent).toContain('100.0%');
});

test('pending replay shows provisional placer, preserves v1 and rejects stale same-length results', async () => {
  const user = { userId: 'viewer', displayName: 'Viewer', isGuest: false, accuracyEnabled: true };
  h.setStoredUser(user);
  me.value = user;
  connect();
  const moves = MOVES.slice(0, 3);
  const placements = moves.map(() => ({ actor: 'BLACK', beforeAssignment: true }));
  const mount = async (replayId: string) => {
    render(null, document.getElementById('app')!);
    await flush();
    await mountReplay('/replay/g1?move=2', { '/api/games/g1': { body: { game: makeGame({
      moves, replayId, placements, provisional: true, black_player_name: 'An',
    }) } } });
  };
  const key = 'gvn_accuracy_v1:' + JSON.stringify(['viewer', null, 'g1']);
  const legacy = JSON.stringify({ version: 'accuracy-v1', mode: 'time', preset: 'fast',
    readings: moves.map((_, ply) => ({ ply, total: 3, winrateBlack: .4 })) });
  localStorage.setItem(key, legacy);
  await mount('first');
  expect(document.querySelector('.rp-placement')?.textContent).toContain('Black · An (provisional)');
  const result = () => document.querySelector('.accuracy-result');
  expect(result()).toBeNull();
  let ply = 0;
  h.setAckHandler(() => {
    const i = ply++;
    return { ok: true, total: 3, ply: i, replayId: 'first', winrateBlack: .5, build: 'test', variant: 'single',
      evidence: { ...placements[i], color: moves[i]!.color, choices: 225 - i, rule: 'freestyle', terminal: null },
      stats: { reason: 'time', totalNodes: 100, timeMs: 5000 } };
  });
  document.querySelector<HTMLButtonElement>('.rp-accuracy button')!.click();
  await flush();
  expect(result()?.textContent).toContain('Before assignment');
  expect(result()?.textContent).not.toContain('Unknown player');
  expect(result()?.textContent).toContain('Final position unsearched');
  expect(result()?.querySelector('tbody tr:nth-child(2)')?.textContent).toContain('WhiteBlack · An (provisional)');
  expect(result()?.querySelector('.accuracy-player')?.textContent).toContain('0/0');
  await mount('first');
  expect(result()?.textContent).toContain('accuracy-v2');
  await mount('replacement');
  expect(result()).toBeNull();
  ply = 0;
  document.querySelector<HTMLButtonElement>('.rp-accuracy button')!.click();
  await flush();
  expect(result()).toBeNull();
  expect(localStorage.getItem(key)).toBe(legacy);
});

describe('#645 members ask, the owner runs', () => {
  const member = { userId: 'm1', displayName: 'Member', isGuest: false };
  const savedResult = () => ({ version: 'accuracy-v2', mode: 'time', preset: 'medium', seconds: 42,
    readings: MOVES.map((m, ply) => ({ ply, total: MOVES.length, replayId: 'history', winrateBlack: .5, reached: true, build: 'B', variant: 'multi',
      evidence: { color: m.color, actor: m.color, choices: 225 - ply, rule: 'freestyle', terminal: ply === 8 ? 1 : null },
      stats: { reason: 'time', totalNodes: 10, timeMs: 30000 } })) });
  const signIn = (user: any) => { h.setStoredUser(user); me.value = user; connect(); };
  const mount = (asked: object, post: () => Response = () => new Response('{}')) => mountReplay('/replay/g1', {
    '/api/games/g1': { body: { game: makeGame() } },
    '/api/accuracy/games/g1': (_url: string, init?: RequestInit) => init?.method === 'POST' ? post() : new Response(JSON.stringify(asked)),
  });
  const panel = () => document.querySelector('.rp-accuracy');

  test('a member sends a request and never sees the run controls', async () => {
    signIn(member);
    await mount({ canRequest: true, status: null, result: null },
      () => new Response(JSON.stringify({ canRequest: true, status: 'pending', result: null })));
    expect(panel()!.querySelector('select')).toBeNull();
    const ask = panel()!.querySelector<HTMLButtonElement>('[data-testid=accuracy-ask]')!;
    ask.click();
    await flush();
    expect(panel()!.querySelector('[data-testid=accuracy-ask]')).toBeNull();
    expect(panel()!.textContent).toMatch(/Request sent|Đã gửi yêu cầu/);
    expect(h.hosts).toHaveLength(0);
  });
  test('a result announced while the page is open replaces the waiting text', async () => {
    signIn(member);
    const answer: Record<string, unknown> = { canRequest: true, status: 'pending', result: null };
    await mount(answer);
    expect(panel()!.textContent).toMatch(/Request sent|Đã gửi yêu cầu/);
    Object.assign(answer, { status: 'done', result: savedResult() });
    const { notifications } = await import('../src/shell-store');
    notifications.value = [{ id: 1, type: 'accuracy_done', payload: { game: { id: 'other' } } } as any];
    await flush();
    expect(panel()!.querySelector('.accuracy-result')).toBeNull();
    notifications.value = [{ id: 2, type: 'accuracy_done', payload: { game: { id: 'g1' } } } as any];
    await flush();
    expect(panel()!.querySelectorAll('svg')).toHaveLength(2);
    notifications.value = [];
  });
  test('a refused request shows why and can be retried', async () => {
    signIn(member);
    await mount({ canRequest: true, status: null, result: null },
      () => new Response(JSON.stringify({ code: 'ACCURACY_LIMIT', error: 'x' }), { status: 429 }));
    const ask = () => panel()!.querySelector<HTMLButtonElement>('[data-testid=accuracy-ask]')!;
    ask().click();
    await flush();
    expect(panel()!.textContent).toMatch(/3 requests waiting|3 yêu cầu chờ/);
    expect(ask().disabled).toBe(false);
  });
  test('the requester sees the saved result', async () => {
    signIn(member);
    await mount({ canRequest: true, status: 'done', result: savedResult() });
    expect(panel()!.querySelectorAll('svg')).toHaveLength(2);
    expect(panel()!.textContent).toContain('42 s');
    expect(panel()!.querySelector('button')).toBeNull();
  });
  test('a result for another history is not shown', async () => {
    signIn(member);
    const result = savedResult();
    result.readings.forEach((r) => { r.replayId = 'old'; });
    await mount({ canRequest: true, status: 'done', result });
    expect(panel()!.querySelector('.accuracy-result')).toBeNull();
  });
  test.each([
    ['nothing to ask for', member, { canRequest: false, status: null, result: null }],
    ['a guest', { ...member, isGuest: true }, { canRequest: true, status: null, result: null }],
  ])('no panel: %s', async (_n, user, asked) => {
    signIn(user);
    await mount(asked);
    expect(h.boards.length).toBeGreaterThan(0);
    expect(panel()).toBeNull();
  });
  test('the owner gets the run controls and the saved result', async () => {
    signIn({ ...member, accuracyEnabled: true });
    await mount({ canRequest: true, status: 'done', result: savedResult() });
    expect(panel()!.querySelectorAll('select')).toHaveLength(2);
    expect(panel()!.querySelector('[data-testid=accuracy-ask]')).toBeNull();
    expect(panel()!.textContent).toContain('42 s');
  });
});

// #672, was client/tests/tournament-history-reason (#471): the header never shows an engine code.
test.each([['win', 'BLACK', 'history.reason_normal'], ['agreement', 'draw', 'history.reason_draw_agreement']])('header: stored reason %s reads as text', async (reason, winner, key) => {
  await mountReplay('/replay/g1', { '/api/games/g1': { body: { game: makeGame({ reason, winner }) } } });
  expect(document.body.textContent).toContain(t(key));
});
