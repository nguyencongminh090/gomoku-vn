import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: { getUser: () => null, setUser() {}, hasBelievedSession: () => false, logout: async () => true },
    SocketClient: { shared: () => { throw new Error('no socket'); } },
  };
});

const { navigate } = await import('../src/router');
const { me } = await import('../src/socket');
const { Avatar } = await import('../src/ui');
const { default: Rankings } = await import('../src/pages/rankings');

const player = (rank: number, overrides: object = {}) => ({
  rank,
  userId: `u${rank}`,
  username: `user${rank}`,
  displayName: `Player ${rank}`,
  avatarUrl: `/api/profile/avatar/u${rank}.webp?v=1`,
  country: 'VN',
  rating: 1700 - rank * 10,
  games: 20,
  delta7: rank % 2 ? 12 : -5,
  provisional: false,
  club: null,
  ...overrides,
});

const flush = () => vi.advanceTimersByTimeAsync(20);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  vi.stubGlobal('scrollTo', () => {});
  document.body.innerHTML = '<div id="app"></div>';
  me.value = null;
});

afterEach(async () => {
  render(null, document.getElementById('app')!);
  await flush();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('Avatar renders .pav img and app.css constrains .pav img with object-fit: cover', async () => {
  render(<Avatar url="/api/profile/avatar/u1.webp?v=2" name="Alice" small />, document.getElementById('app')!);
  const span = document.querySelector('span.pav.pav--sm');
  const img = span?.querySelector('img');
  expect(span).not.toBeNull();
  expect(img?.getAttribute('src')).toBe('/api/profile/avatar/u1.webp?v=2');

  const fsMod = await import(/* @vite-ignore */ `${'node:fs'}`);
  const css: string = fsMod.readFileSync('src/app.css', 'utf8');
  expect(css).toMatch(/\.pav\s+img\s*\{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*object-fit:\s*cover/s);
});

test('Rankings table wrapper has id="rk-wrap" for LED-board and mobile CSS parity', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle',
      scope: 'all',
      minGames: 5,
      players: [player(1), player(2), player(3), player(4)],
      pagination: { page: 1, limit: 50, total: 4, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await flush();

  const wrap = document.getElementById('rk-wrap');
  expect(wrap).not.toBeNull();
  expect(wrap!.classList.contains('ptbl-wrap')).toBe(true);
  expect(wrap!.querySelector('table.ptbl tbody tr')).not.toBeNull();
});

test('search input debounces fetch and history.replaceState by 250 ms', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1)], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    }),
  } as any);
  const replaceSpy = vi.spyOn(history, 'replaceState');

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await flush();
  fetchSpy.mockClear();
  replaceSpy.mockClear();

  const input = document.querySelector('input[type=search]') as HTMLInputElement;
  for (const val of ['a', 'al', 'ali']) {
    input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(100);
  }
  // Still inside the 250 ms debounce window after the last keystroke.
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(replaceSpy).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(170);
  expect(replaceSpy).toHaveBeenCalledTimes(1);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(fetchSpy.mock.calls[0]![0]).toBe('/api/rankings?category=freestyle&q=ali');
});

test('signed-out visitor opening ?scope=friends falls back to scope=all and selects the all tab', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1)], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings?scope=friends');
  render(<Rankings />, document.getElementById('app')!);
  await flush();

  expect(fetchSpy.mock.calls.map(([u]) => u)).toEqual(['/api/rankings?category=freestyle']);
  const scopeTabs = [...document.querySelectorAll('.ptabs [role=tab]')];
  expect(scopeTabs).toHaveLength(1);
  expect(scopeTabs[0]!.getAttribute('aria-selected')).toBe('true');
});

test('clubless member opening ?scope=club clamps to scope=all after /api/clubs/mine settles', async () => {
  me.value = { userId: 'u1', displayName: 'Alice', isGuest: false };
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
    if (s === '/api/rankings/me') return { ok: true, json: async () => ({ userId: 'u1', minGames: 5, ratings: {} }) } as any;
    if (s === '/api/clubs/mine') return { ok: true, json: async () => ({ clubs: [] }) } as any;
    return {
      ok: true,
      json: async () => ({
        category: 'freestyle', scope: 'all', minGames: 5,
        players: [player(1)], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      }),
    } as any;
  });

  navigate('/rankings?scope=club');
  render(<Rankings />, document.getElementById('app')!);
  await flush();
  await flush();

  const rankingCalls = fetchSpy.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/rankings?'));
  expect(rankingCalls).toEqual(['/api/rankings?category=freestyle']);
  const allTab = document.querySelector('.ptabs [role=tab]');
  expect(allTab?.getAttribute('aria-selected')).toBe('true');
});

test('Flag caches Intl.DisplayNames per language instead of constructing per row', async () => {
  const { lang } = await import('../src/i18n');
  lang.value = 'en';
  const RealDisplayNames = Intl.DisplayNames;
  let constructed = 0;
  class CountingDisplayNames extends RealDisplayNames {
    constructor(locales: Intl.LocalesArgument, options: Intl.DisplayNamesOptions) {
      super(locales, options);
      constructed++;
    }
  }
  vi.stubGlobal('Intl', { ...Intl, DisplayNames: CountingDisplayNames });

  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1, { country: 'VN' }), player(2, { country: 'US' }), player(3, { country: 'JP' }), player(4, { country: 'KR' }), player(5, { country: 'DE' })],
      pagination: { page: 1, limit: 50, total: 5, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await flush();

  expect(document.querySelectorAll('.rk-flag')).toHaveLength(5);
  expect(constructed).toBe(1);
  vi.unstubAllGlobals();
  lang.value = 'vi';
});

test('Rankings renders mover ticker under the nav, outside the board card, as v1 and runs/skips 5s intro once per session', async () => {
  sessionStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1, { delta7: 18 }), player(2, { delta7: -9 }), player(3, { delta7: 0 }), player(4, { delta7: 4 })],
      pagination: { page: 1, limit: 50, total: 4, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await vi.advanceTimersByTimeAsync(150);

  // Ticker is the first child of .rk-page (as v1) and excludes 0-delta players (3 movers × 2 loop copies = 6)
  const ticker = document.querySelector('.rk-page > [data-testid=rk-ticker]');
  expect(ticker).not.toBeNull();
  expect(ticker!.querySelectorAll('.rk-tk')).toHaveLength(6);

  // Intro started once per session with #rk-skip; clicking skip ends it cleanly
  expect(document.documentElement.classList.contains('rk-intro')).toBe(true);
  const skip = document.getElementById('rk-skip') as HTMLButtonElement;
  expect(skip).not.toBeNull();
  skip.click();
  await vi.advanceTimersByTimeAsync(150);
  expect(document.documentElement.classList.contains('rk-intro')).toBe(false);
  expect(document.getElementById('rk-skip')!.hidden).toBe(true);
  expect(sessionStorage.getItem('rk-intro')).toBe('1');
});
